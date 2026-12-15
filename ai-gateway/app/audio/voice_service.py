import asyncio
import importlib.util
import io
import logging
import os
import tempfile
import threading
import time
import wave
from collections import OrderedDict
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
import numpy as np

from app.config import (
    AI_PIPER_VOICES_DIR,
    AI_STT_ENABLED,
    AI_TTS_ENABLED,
    AI_WHISPER_COMPUTE_TYPE,
    AI_WHISPER_DEVICE,
    AI_WHISPER_MODEL,
)

logger = logging.getLogger("ai_gateway.voice")

PIPER_VOICE_BASE_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0"

JUDGE_VOICE_MAP: Dict[str, Dict[str, Any]] = {
    "vikram": {
        "name": "en_US-ryan-medium",
        "path": "en/en_US/ryan/medium/en_US-ryan-medium",
        "length_scale": 0.90,
    },
    "garry": {
        "name": "en_US-joe-medium",
        "path": "en/en_US/joe/medium/en_US-joe-medium",
        "length_scale": 0.88,
    },
    "aarav": {
        "name": "en_GB-alan-medium",
        "path": "en/en_GB/alan/medium/en_GB-alan-medium",
        "length_scale": 0.96,
    },
    "default": {
        "name": "en_US-lessac-medium",
        "path": "en/en_US/lessac/medium/en_US-lessac-medium",
        "length_scale": 0.94,
    },
}

DEFAULT_STT_PROMPT = (
    "Startup founder pitch, ARR, MRR, CAC, LTV, TAM, SAM, SOM, B2B SaaS, "
    "burn rate, runway, unit economics, gross margin, seed round, FounderHQ."
)

MAX_TTS_CACHE_ITEMS = 128


class VoiceError(RuntimeError):
    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


def _decode_audio_to_float32(audio_bytes: bytes, filename: str) -> np.ndarray:
    """
    Decode compressed browser audio (webm/opus/ogg/mp4/wav) into 16 kHz mono float32 PCM
    directly via PyAV without `metadata_errors="ignore"` (incompatible with PyAV >= 19).
    """
    import av

    def _decode_from_container(source) -> np.ndarray:
        with av.open(source, mode="r") as container:
            audio_streams = [s for s in container.streams if s.type == "audio"]
            if not audio_streams:
                raise VoiceError("No audio stream found in uploaded file.", status_code=400)
            stream = audio_streams[0]
            resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
            parts = []
            for frame in container.decode(stream):
                resampled = resampler.resample(frame)
                frames = resampled if isinstance(resampled, list) else [resampled]
                for rf in frames:
                    if rf is not None:
                        parts.append(rf.to_ndarray().reshape(-1))
            # Flush resampler tail
            flushed = resampler.resample(None)
            if flushed:
                frames = flushed if isinstance(flushed, list) else [flushed]
                for rf in frames:
                    if rf is not None:
                        parts.append(rf.to_ndarray().reshape(-1))
            if not parts:
                return np.zeros((0,), dtype=np.float32)
            return np.concatenate(parts).astype(np.float32, copy=False)

    try:
        return _decode_from_container(io.BytesIO(audio_bytes))
    except VoiceError:
        raise
    except Exception:
        # Some MP4/MOV containers require a seekable file on disk
        suffix = Path(filename or "audio.webm").suffix or ".webm"
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(audio_bytes)
                tmp_path = tmp.name
            return _decode_from_container(tmp_path)
        except VoiceError:
            raise
        except Exception as exc:
            raise VoiceError(f"Could not decode audio payload: {exc}", status_code=400) from exc
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass


class VoiceService:
    """Self-hosted CPU speech-to-text (faster-whisper) and neural text-to-speech (piper-tts)."""

    def __init__(self, voices_dir: str = AI_PIPER_VOICES_DIR):
        self.voices_dir = Path(voices_dir)
        self._whisper_lock = threading.Lock()
        self._whisper_infer_lock = threading.Lock()
        self._whisper_model: Any = None
        self._tts_lock = threading.Lock()
        self._piper_voices: Dict[str, Any] = {}
        self._tts_cache: "OrderedDict[tuple[str, str], bytes]" = OrderedDict()
        self._tts_cache_lock = threading.Lock()
        self._downloading_voices: set[str] = set()
        self._download_lock = threading.Lock()
        self._warmup_started = False

    def status(self) -> Dict[str, Any]:
        stt_installed = importlib.util.find_spec("faster_whisper") is not None
        tts_installed = importlib.util.find_spec("piper") is not None
        cached_voices = []
        if self.voices_dir.exists():
            cached_voices = sorted(p.stem for p in self.voices_dir.glob("*.onnx"))
        return {
            "stt_enabled": AI_STT_ENABLED,
            "stt_available": AI_STT_ENABLED and stt_installed,
            "whisper_model": AI_WHISPER_MODEL,
            "whisper_loaded": self._whisper_model is not None,
            "tts_enabled": AI_TTS_ENABLED,
            "tts_available": AI_TTS_ENABLED and tts_installed,
            "voices_dir": str(self.voices_dir),
            "cached_voices": cached_voices,
            "loaded_voices": sorted(self._piper_voices.keys()),
            "supported_profiles": list(JUDGE_VOICE_MAP.keys()),
        }

    def start_background_warmup(self) -> None:
        """Preload locally cached Whisper & Piper models off the request path."""
        if self._warmup_started:
            return
        self._warmup_started = True
        threading.Thread(target=self._warmup_sync, daemon=True, name="voice-warmup").start()

    def _warmup_sync(self) -> None:
        if AI_TTS_ENABLED and importlib.util.find_spec("piper") is not None and self.voices_dir.exists():
            try:
                from piper.voice import PiperVoice

                for onnx_path in sorted(self.voices_dir.glob("*.onnx")):
                    name = onnx_path.stem
                    if name in self._piper_voices:
                        continue
                    try:
                        t0 = time.perf_counter()
                        voice = PiperVoice.load(str(onnx_path))
                        with self._tts_lock:
                            self._piper_voices[name] = voice
                        logger.info("[Voice] Preloaded Piper voice '%s' in %.2fs", name, time.perf_counter() - t0)
                    except Exception as exc:
                        logger.warning("[Voice] Failed preloading Piper voice '%s': %s", name, exc)
            except Exception as exc:
                logger.warning("[Voice] Piper warmup skipped: %s", exc)

        if AI_STT_ENABLED and importlib.util.find_spec("faster_whisper") is not None:
            try:
                t0 = time.perf_counter()
                self._get_whisper_model(local_only_first=True)
                logger.info("[Voice] Preloaded Whisper '%s' in %.2fs", AI_WHISPER_MODEL, time.perf_counter() - t0)
            except Exception as exc:
                logger.info("[Voice] Whisper warmup deferred (%s)", exc)

    def _get_whisper_model(self, local_only_first: bool = True):
        if self._whisper_model is not None:
            return self._whisper_model
        with self._whisper_lock:
            if self._whisper_model is not None:
                return self._whisper_model
            try:
                from faster_whisper import WhisperModel
            except ImportError as exc:
                raise VoiceError("faster-whisper is not installed on ai-gateway.", status_code=503) from exc

            cpu_threads = min(4, max(1, os.cpu_count() or 2))
            if local_only_first:
                try:
                    self._whisper_model = WhisperModel(
                        AI_WHISPER_MODEL,
                        device=AI_WHISPER_DEVICE,
                        compute_type=AI_WHISPER_COMPUTE_TYPE,
                        cpu_threads=cpu_threads,
                        local_files_only=True,
                    )
                    return self._whisper_model
                except Exception:
                    pass

            logger.info(
                "[Voice] Loading faster-whisper model '%s' (%s/%s)...",
                AI_WHISPER_MODEL,
                AI_WHISPER_DEVICE,
                AI_WHISPER_COMPUTE_TYPE,
            )
            try:
                self._whisper_model = WhisperModel(
                    AI_WHISPER_MODEL,
                    device=AI_WHISPER_DEVICE,
                    compute_type=AI_WHISPER_COMPUTE_TYPE,
                    cpu_threads=cpu_threads,
                )
            except Exception as exc:
                raise VoiceError(f"Whisper model '{AI_WHISPER_MODEL}' unavailable: {exc}", status_code=503) from exc
            return self._whisper_model

    def _transcribe_sync(
        self,
        audio_bytes: bytes,
        filename: str,
        language: Optional[str],
        prompt: Optional[str],
    ) -> Dict[str, Any]:
        if not AI_STT_ENABLED:
            raise VoiceError("Speech-to-text is disabled.", status_code=503)
        if not audio_bytes:
            raise VoiceError("Audio payload is empty.", status_code=400)

        started = time.perf_counter()
        model = self._get_whisper_model(local_only_first=True)
        audio_array = _decode_audio_to_float32(audio_bytes, filename)
        if audio_array.size < 800:  # < 50ms of 16kHz audio
            return {
                "text": "",
                "language": language or "en",
                "duration_seconds": 0.0,
                "latency_ms": round((time.perf_counter() - started) * 1000.0, 1),
                "model": AI_WHISPER_MODEL,
            }

        try:
            with self._whisper_infer_lock:
                segments, info = model.transcribe(
                    audio_array,
                    language=language or "en",
                    vad_filter=False,
                    beam_size=1,
                    best_of=1,
                    condition_on_previous_text=False,
                    initial_prompt=prompt or DEFAULT_STT_PROMPT,
                )
                transcript = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
            latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
            return {
                "text": transcript,
                "language": getattr(info, "language", language or "en"),
                "duration_seconds": round(float(getattr(info, "duration", 0.0) or 0.0), 2),
                "latency_ms": latency_ms,
                "model": AI_WHISPER_MODEL,
            }
        except VoiceError:
            raise
        except Exception as exc:
            logger.exception("[Voice] Transcription failed")
            raise VoiceError(f"Audio transcription failed: {exc}", status_code=500) from exc

    async def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str = "audio.webm",
        language: Optional[str] = "en",
        prompt: Optional[str] = None,
    ) -> Dict[str, Any]:
        return await asyncio.to_thread(self._transcribe_sync, audio_bytes, filename, language, prompt)

    def _resolve_voice_spec(self, voice_id: str) -> Dict[str, Any]:
        key = (voice_id or "default").strip().lower()
        return JUDGE_VOICE_MAP.get(key, JUDGE_VOICE_MAP["default"])

    def _download_voice_files_sync(self, spec: Dict[str, Any]) -> None:
        name = spec["name"]
        try:
            self.voices_dir.mkdir(parents=True, exist_ok=True)
            model_path = self.voices_dir / f"{name}.onnx"
            config_path = self.voices_dir / f"{name}.onnx.json"
            for ext, target in ((".onnx", model_path), (".onnx.json", config_path)):
                if target.exists() and target.stat().st_size > 0:
                    continue
                url = f"{PIPER_VOICE_BASE_URL}/{spec['path']}{ext}?download=true"
                tmp_target = target.with_suffix(target.suffix + ".tmp")
                logger.info("[Voice] Background downloading Piper voice asset %s...", target.name)
                with httpx.Client(follow_redirects=True, timeout=httpx.Timeout(15.0, read=45.0)) as client:
                    with client.stream("GET", url) as resp:
                        if resp.status_code != 200:
                            raise VoiceError(
                                f"Failed to download Piper voice '{name}' (HTTP {resp.status_code})",
                                status_code=503,
                            )
                        with open(tmp_target, "wb") as out_f:
                            for chunk in resp.iter_bytes():
                                out_f.write(chunk)
                tmp_target.replace(target)
        except Exception as exc:
            logger.warning("[Voice] Background Piper voice download failed for '%s': %s", name, exc)
            for ext in (".onnx.tmp", ".onnx.json.tmp"):
                p = self.voices_dir / f"{name}{ext}"
                if p.exists():
                    p.unlink(missing_ok=True)
        finally:
            with self._download_lock:
                self._downloading_voices.discard(name)

    def _schedule_voice_download(self, spec: Dict[str, Any]) -> None:
        name = spec["name"]
        with self._download_lock:
            if name in self._downloading_voices:
                return
            self._downloading_voices.add(name)
        threading.Thread(
            target=self._download_voice_files_sync,
            args=(spec,),
            daemon=True,
            name=f"piper-dl-{name}",
        ).start()

    def _get_local_cached_voice_path(self, preferred_name: str) -> Optional[Path]:
        if not self.voices_dir.exists():
            return None
        preferred = self.voices_dir / f"{preferred_name}.onnx"
        preferred_cfg = self.voices_dir / f"{preferred_name}.onnx.json"
        if preferred.exists() and preferred.stat().st_size > 0 and preferred_cfg.exists():
            return preferred
        # Fall back to any cached local Piper voice immediately rather than blocking on network download
        for candidate in sorted(self.voices_dir.glob("*.onnx")):
            cfg = candidate.with_suffix(".onnx.json")
            if candidate.stat().st_size > 0 and cfg.exists():
                return candidate
        return None

    def _get_piper_voice(self, voice_id: str) -> tuple[Any, float, str]:
        spec = self._resolve_voice_spec(voice_id)
        name = spec["name"]
        length_scale = float(spec.get("length_scale", 0.94))

        if name in self._piper_voices:
            return self._piper_voices[name], length_scale, name

        local_path = self._get_local_cached_voice_path(name)
        if local_path is None:
            # No voice cached on disk yet — warm in background and return fast 503 so frontend uses browser speech
            self._schedule_voice_download(spec)
            raise VoiceError(f"Piper voice '{name}' is downloading in background.", status_code=503)

        resolved_name = local_path.stem
        if resolved_name != name:
            # Requested judge voice isn't cached yet; download in background while using local cached voice now
            self._schedule_voice_download(spec)

        if resolved_name in self._piper_voices:
            return self._piper_voices[resolved_name], length_scale, resolved_name

        with self._tts_lock:
            if resolved_name in self._piper_voices:
                return self._piper_voices[resolved_name], length_scale, resolved_name
            try:
                from piper.voice import PiperVoice
            except ImportError as exc:
                raise VoiceError("piper-tts is not installed on ai-gateway.", status_code=503) from exc

            voice = PiperVoice.load(str(local_path))
            self._piper_voices[resolved_name] = voice
            return voice, length_scale, resolved_name

    def _synthesize_sync(self, text: str, voice_id: str) -> bytes:
        if not AI_TTS_ENABLED:
            raise VoiceError("Text-to-speech is disabled.", status_code=503)
        cleaned = (text or "").strip()
        if not cleaned:
            raise VoiceError("Text must not be empty.", status_code=400)

        cache_key = ((voice_id or "default").strip().lower(), cleaned)
        with self._tts_cache_lock:
            cached = self._tts_cache.get(cache_key)
            if cached is not None:
                self._tts_cache.move_to_end(cache_key)
                return cached

        voice, length_scale, _resolved_name = self._get_piper_voice(voice_id)
        syn_config = None
        try:
            from piper.config import SynthesisConfig

            syn_config = SynthesisConfig(length_scale=length_scale)
        except Exception:
            syn_config = None

        buf = io.BytesIO()
        with wave.open(buf, "wb") as wav_file:
            voice.synthesize_wav(cleaned, wav_file, syn_config=syn_config)
        wav_bytes = buf.getvalue()

        with self._tts_cache_lock:
            self._tts_cache[cache_key] = wav_bytes
            self._tts_cache.move_to_end(cache_key)
            while len(self._tts_cache) > MAX_TTS_CACHE_ITEMS:
                self._tts_cache.popitem(last=False)

        return wav_bytes

    async def synthesize_wav(self, text: str, voice_id: str = "vikram") -> bytes:
        return await asyncio.to_thread(self._synthesize_sync, text, voice_id)


voice_service = VoiceService()
