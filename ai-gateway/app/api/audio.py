from typing import Any, Dict, Optional

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from app.audio.voice_service import VoiceError, voice_service

router = APIRouter(prefix="/api/v1/gateway/audio", tags=["ai-gateway-audio"])

MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25 MB


class SpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    voice: str = Field(default="vikram", max_length=64)


@router.get("/status")
async def audio_status() -> Dict[str, Any]:
    return voice_service.status()


@router.post("/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default="en"),
    prompt: Optional[str] = Form(default=None),
) -> Dict[str, Any]:
    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds 25 MB limit.")
    try:
        return await voice_service.transcribe_bytes(
            audio_bytes=raw_bytes,
            filename=file.filename or "audio.webm",
            language=language,
            prompt=prompt,
        )
    except VoiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/speak")
async def speak_text(req: SpeakRequest) -> Response:
    try:
        wav_bytes = await voice_service.synthesize_wav(req.text, voice_id=req.voice)
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={"Cache-Control": "no-store"},
        )
    except VoiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
