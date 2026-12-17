import asyncio
import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

# Ensure ai-gateway package root is importable
GATEWAY_ROOT = Path(__file__).resolve().parents[1]
if str(GATEWAY_ROOT) not in sys.path:
    sys.path.insert(0, str(GATEWAY_ROOT))

from app.cache import GatewayCache  # noqa: E402
from app.gateway.concurrency import InferenceLimiter, QueueFullError  # noqa: E402
from app.gateway.service import AIGatewayService  # noqa: E402
from app.providers.base import ProviderError, ProviderResponse  # noqa: E402
from app.providers.ollama_provider import OllamaProvider, extract_json_object, parse_keep_alive  # noqa: E402
from main import app  # noqa: E402


def test_parse_keep_alive_converts_numeric_strings_to_int():
    assert parse_keep_alive("-1") == -1
    assert isinstance(parse_keep_alive("-1"), int)
    assert parse_keep_alive("0") == 0
    assert parse_keep_alive("24h") == "24h"


def test_extract_json_object_handles_markdown_fences():
    raw = 'Here is the result:\n```json\n{"subject": "Hello", "score": 9}\n```'
    parsed = extract_json_object(raw)
    assert parsed == {"subject": "Hello", "score": 9}


@pytest.mark.asyncio
async def test_gateway_caches_low_temperature_responses():
    fake_ollama = MagicMock(spec=OllamaProvider)
    fake_ollama.generate = AsyncMock(
        return_value=ProviderResponse(
            provider="ollama",
            model="qwen2.5:1.5b",
            text="Cached reply",
            prompt_tokens=12,
            completion_tokens=6,
            total_tokens=18,
            latency_ms=42.0,
        )
    )
    service = AIGatewayService(
        ollama_provider=fake_ollama,
        limiter=InferenceLimiter(max_concurrent=1, max_queue_size=4),
    )

    with patch("app.gateway.service.gateway_cache", GatewayCache(redis_url="redis://127.0.0.1:1")):
        first = await service.infer(
            messages=[{"role": "user", "content": "Summarize NRR"}],
            task_name="unit_test_cache",
            temperature=0.2,
            use_cache=True,
        )
        second = await service.infer(
            messages=[{"role": "user", "content": "Summarize NRR"}],
            task_name="unit_test_cache",
            temperature=0.2,
            use_cache=True,
        )

    assert first["cached"] is False
    assert second["cached"] is True
    assert second["text"] == "Cached reply"
    assert fake_ollama.generate.await_count == 1


@pytest.mark.asyncio
async def test_inference_limiter_serializes_and_bounds_queue():
    limiter = InferenceLimiter(max_concurrent=1, max_queue_size=1, queue_timeout=2.0)
    active_peaks = []
    current = 0

    async def hold_slot():
        nonlocal current
        async with limiter.acquire():
            current += 1
            active_peaks.append(current)
            await asyncio.sleep(0.05)
            current -= 1

    # 1 active + 1 queued succeeds sequentially
    await asyncio.gather(hold_slot(), hold_slot())
    assert max(active_peaks) == 1

    # Overflowing queue raises QueueFullError
    async with limiter.acquire():
        t_queued = asyncio.create_task(limiter.acquire().__aenter__())
        await asyncio.sleep(0.01)
        with pytest.raises(QueueFullError):
            async with limiter.acquire():
                pass
        t_queued.cancel()
        try:
            await t_queued
        except BaseException:
            pass


@pytest.mark.asyncio
async def test_ollama_vram_oom_triggers_cpu_fallback():
    provider = OllamaProvider(base_url="http://mock-ollama:11434")
    call_kwargs = []

    async def fake_post_chat(client, model, req, num_ctx_override=None, num_gpu_override=None):
        call_kwargs.append((num_ctx_override, num_gpu_override))
        if num_gpu_override is None:
            raise ProviderError("CUDA error: out of memory allocating VRAM", status_code=500)
        return {
            "model": model,
            "message": {"role": "assistant", "content": '{"ok": true}'},
            "prompt_eval_count": 10,
            "eval_count": 5,
            "eval_duration": 500_000_000,
            "done": True,
        }

    with patch.object(provider, "_post_chat", side_effect=fake_post_chat):
        from app.providers.base import ProviderRequest

        res = await provider.generate(
            ProviderRequest(messages=[{"role": "user", "content": "hi"}], json_mode=True)
        )

    assert res.offload_mode == "cpu_fallback"
    assert res.parsed_json == {"ok": True}
    assert call_kwargs[1][1] == 0


def test_health_and_generate_json_endpoints():
    mock_health = {"available": True, "available_models": ["qwen2.5:1.5b"], "loaded_models": []}
    mock_resp = {
        "provider": "ollama",
        "model": "qwen2.5:1.5b",
        "text": '{"question": "What is your CAC?"}',
        "parsed_json": {"question": "What is your CAC?"},
        "tool_calls": [],
        "prompt_tokens": 15,
        "completion_tokens": 9,
        "total_tokens": 24,
        "latency_ms": 110.5,
        "ttft_ms": 20.0,
        "tokens_per_sec": 45.0,
        "finish_reason": "stop",
        "offload_mode": "auto",
        "cached": False,
    }

    with (
        patch("app.api.health.ai_gateway_service.ollama.health", AsyncMock(return_value=mock_health)),
        patch("app.api.inference.ai_gateway_service.infer", AsyncMock(return_value=mock_resp)),
    ):
        client = TestClient(app)
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["ollama_available"] is True

        g = client.post(
            "/api/v1/gateway/generate-json",
            json={"prompt": "Ask one VC question", "task_name": "griller"},
        )
        assert g.status_code == 200
        assert g.json()["parsed_json"]["question"] == "What is your CAC?"


def test_audio_status_transcribe_and_speak_endpoints():
    from app.audio.voice_service import voice_service

    client = TestClient(app)

    status_resp = client.get("/api/v1/gateway/audio/status")
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["stt_available"] is True
    assert status_data["tts_available"] is True
    assert set(["vikram", "garry", "aarav"]).issubset(set(status_data["supported_profiles"]))

    mock_stt = {
        "text": "Our ARR is 12 lakh with 4 month payback.",
        "language": "en",
        "duration_seconds": 3.2,
        "latency_ms": 140.0,
        "model": "base.en",
    }
    with patch.object(voice_service, "transcribe_bytes", AsyncMock(return_value=mock_stt)):
        tr = client.post(
            "/api/v1/gateway/audio/transcribe",
            files={"file": ("pitch.webm", b"RIFFfakewebm", "audio/webm")},
            data={"language": "en"},
        )
    assert tr.status_code == 200
    assert tr.json()["text"] == mock_stt["text"]

    fake_wav = b"RIFF\x24\x00\x00\x00WAVEfmt "
    with patch.object(voice_service, "synthesize_wav", AsyncMock(return_value=fake_wav)):
        sp = client.post(
            "/api/v1/gateway/audio/speak",
            json={"text": "Walk me through your CAC.", "voice": "vikram"},
        )
    assert sp.status_code == 200
    assert sp.headers["content-type"].startswith("audio/wav")
    assert sp.content == fake_wav


def test_decode_audio_to_float32_handles_wav_bytes():
    import io
    import wave
    import numpy as np
    from app.audio.voice_service import _decode_audio_to_float32

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes((np.zeros(1600, dtype=np.int16)).tobytes())

    arr = _decode_audio_to_float32(buf.getvalue(), "sample.wav")
    assert isinstance(arr, np.ndarray)
    assert arr.dtype == np.float32
    assert arr.size >= 1500


@pytest.mark.asyncio
async def test_griller_fast_path_prefers_gemini_and_falls_back_to_installed_ollama():
    from app.providers.gemini_provider import GeminiProvider

    fake_gemini = MagicMock(spec=GeminiProvider)
    fake_gemini.generate = AsyncMock(
        return_value=ProviderResponse(
            provider="gemini",
            model="gemini-2.5-flash",
            text='{"question": "What is your gross margin?"}',
            parsed_json={"question": "What is your gross margin?"},
            latency_ms=320.0,
        )
    )
    fake_ollama = MagicMock(spec=OllamaProvider)
    fake_ollama.list_models = AsyncMock(return_value=[{"name": "llama3.2:latest"}])
    fake_ollama.generate = AsyncMock(
        return_value=ProviderResponse(
            provider="ollama",
            model="llama3.2:latest",
            text='{"question": "Fallback question?"}',
            parsed_json={"question": "Fallback question?"},
            latency_ms=500.0,
        )
    )

    service = AIGatewayService(
        ollama_provider=fake_ollama,
        gemini_provider=fake_gemini,
        limiter=InferenceLimiter(max_concurrent=1, max_queue_size=4),
    )

    with (
        patch("app.gateway.service.GEMINI_API_KEY", "test-key"),
        patch("app.gateway.service.AI_FAST_GRILLER_USE_GEMINI", True),
        patch("app.gateway.service.gateway_cache", GatewayCache(redis_url="redis://127.0.0.1:1")),
    ):
        res = await service.infer(
            messages=[{"role": "user", "content": "Start pitch"}],
            task_name="griller_opening_question",
            mode="json",
            json_mode=True,
            use_cache=False,
        )
        assert res["provider"] == "gemini"
        assert res["parsed_json"]["question"] == "What is your gross margin?"

        # If Gemini errors, it seamlessly falls back to discovered installed Ollama model
        fake_gemini.generate = AsyncMock(side_effect=ProviderError("Gemini timeout", status_code=504))
        res_fb = await service.infer(
            messages=[{"role": "user", "content": "Start pitch"}],
            task_name="griller_opening_question",
            mode="json",
            json_mode=True,
            use_cache=False,
        )
        assert res_fb["provider"] == "ollama"
        assert res_fb["model"] == "llama3.2:latest"
        called_req = fake_ollama.generate.call_args[0][0]
        assert called_req.model == "llama3.2:latest"


@pytest.mark.asyncio
async def test_ollama_recovers_leaked_text_tool_call_with_malformed_json():
    provider = OllamaProvider(base_url="http://mock-ollama:11434")
    leaked_content = (
        '{"name":"email_generate_draft","parameters":{"company_name":"FounderHQ",'
        '"instructions":"Draft a cold email to Gourav Birwaaz about a meeting",'
        '"lead_company":"Gourav Birwaaz","body_html":"\n\n<html>\n<body><p>Hello</p></body></html>\n",'
        'subject":"Meeting Invitation"}}'
    )

    async def fake_post_chat(client, model, req, num_ctx_override=None, num_gpu_override=None):
        return {
            "model": model,
            "message": {"role": "assistant", "content": leaked_content},
            "prompt_eval_count": 20,
            "eval_count": 30,
            "eval_duration": 500_000_000,
            "done": True,
        }

    with patch.object(provider, "_post_chat", side_effect=fake_post_chat):
        from app.providers.base import ProviderRequest

        res = await provider.generate(
            ProviderRequest(
                messages=[{"role": "user", "content": "Draft a cold email"}],
                tools=[{"name": "email_generate_draft", "description": "Draft email", "parameters": {}}],
            )
        )

    assert len(res.tool_calls) == 1
    assert res.tool_calls[0].name == "email_generate_draft"
    assert res.tool_calls[0].arguments["company_name"] == "FounderHQ"
    assert res.tool_calls[0].arguments["subject"] == "Meeting Invitation"
    assert res.text == ""


@pytest.mark.asyncio
async def test_gateway_respects_shared_deadline_across_candidates():
    fake_ollama = MagicMock(spec=OllamaProvider)
    fake_ollama.list_models = AsyncMock(return_value=[
        {"name": "qwen2.5:1.5b"},
        {"name": "llama3.2:1b"},
        {"name": "qwen2.5:3b"},
    ])
    recorded_timeouts = []

    async def slow_fail(req):
        recorded_timeouts.append(req.timeout_seconds)
        await asyncio.sleep(0.05)
        raise ProviderError("slow failure", status_code=504, retryable=True)

    fake_ollama.generate = AsyncMock(side_effect=slow_fail)
    service = AIGatewayService(
        ollama_provider=fake_ollama,
        limiter=InferenceLimiter(max_concurrent=1, max_queue_size=4, queue_timeout=5.0),
    )

    with (
        patch("app.gateway.service.gateway_cache", GatewayCache(redis_url="redis://127.0.0.1:1")),
        patch("app.gateway.service.AI_ENABLE_GEMINI_FAILOVER", False),
    ):
        with pytest.raises(ProviderError):
            await service.infer(
                messages=[{"role": "user", "content": "Test"}],
                task_name="test_deadline",
                timeout_seconds=2.5,
                use_cache=False,
            )

    # Capped to at most 2 Ollama models, and second timeout reflects elapsed time
    assert len(recorded_timeouts) == 2
    assert recorded_timeouts[1] < recorded_timeouts[0]


@pytest.mark.asyncio
async def test_gateway_stream_chat_emits_tokens_and_done():
    fake_ollama = MagicMock(spec=OllamaProvider)

    async def fake_stream(req):
        yield {"type": "token", "text": "Hello "}
        yield {"type": "token", "text": "world!"}
        yield {
            "type": "done",
            "response": ProviderResponse(
                provider="ollama",
                model="qwen2.5:1.5b",
                text="Hello world!",
                prompt_tokens=10,
                completion_tokens=4,
                total_tokens=14,
                latency_ms=35.0,
                ttft_ms=12.0,
            ),
        }

    fake_ollama.stream_chat = fake_stream
    fake_ollama.list_models = AsyncMock(return_value=[{"name": "qwen2.5:1.5b"}])
    service = AIGatewayService(
        ollama_provider=fake_ollama,
        limiter=InferenceLimiter(max_concurrent=1, max_queue_size=4),
    )

    events = []
    with patch("app.gateway.service.gateway_cache", GatewayCache(redis_url="redis://127.0.0.1:1")):
        async for ev in service.stream_chat(
            messages=[{"role": "user", "content": "Say hi"}],
            task_name="unit_test_stream",
            use_cache=False,
        ):
            events.append(ev)

    assert [e["type"] for e in events] == ["token", "token", "done"]
    assert "".join(e["text"] for e in events if e["type"] == "token") == "Hello world!"
    assert events[-1]["text"] == "Hello world!"
    assert events[-1]["model"] == "qwen2.5:1.5b"


def test_chat_stream_endpoint_emits_sse_and_uses_cache():
    async def fake_service_stream(**kwargs):
        yield {"type": "token", "text": "Hi "}
        yield {"type": "token", "text": "founder!"}
        yield {
            "type": "done",
            "provider": "ollama",
            "model": "qwen2.5:1.5b",
            "text": "Hi founder!",
            "cached": False,
        }

    with patch("app.api.inference.ai_gateway_service.stream_chat", side_effect=fake_service_stream):
        client = TestClient(app)
        with client.stream(
            "POST",
            "/api/v1/gateway/chat/stream",
            json={"messages": [{"role": "user", "content": "Hello"}], "task_name": "chat"},
        ) as resp:
            assert resp.status_code == 200
            lines = [line for line in resp.iter_lines() if line.startswith("data:")]

    assert len(lines) == 3
    assert '"text": "Hi "' in lines[0]
    assert '"type": "done"' in lines[-1]
