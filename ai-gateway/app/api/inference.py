import asyncio
import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.cache import gateway_cache
from app.database import get_db_session, is_db_available
from app.gateway.concurrency import QueueFullError, QueueTimeoutError
from app.gateway.service import ai_gateway_service
from app.models import AITask
from app.providers.base import ProviderError
from app.queue.ai_worker import process_ai_task, publish_ai_task

router = APIRouter(prefix="/api/v1/gateway", tags=["ai-gateway"])


class ChatMessageInput(BaseModel):
    role: Literal["system", "user", "assistant", "model", "tool", "function"] = "user"
    content: str = Field(default="", max_length=32000)
    tool_calls: Optional[List[Dict[str, Any]]] = None
    tool_name: Optional[str] = None


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=32000)
    system_instruction: Optional[str] = Field(default=None, max_length=16000)
    task_name: str = Field(default="default", max_length=128)
    model: Optional[str] = None
    provider: Optional[Literal["ollama", "gemini"]] = None
    temperature: float = Field(default=0.4, ge=0.0, le=2.0)
    max_tokens: int = Field(default=2048, ge=16, le=8192)
    num_ctx: Optional[int] = Field(default=None, ge=512, le=32768)
    timeout_seconds: Optional[float] = Field(default=None, ge=2.0, le=300.0)
    use_cache: bool = True


class GenerateJsonRequest(GenerateRequest):
    json_schema: Optional[Dict[str, Any]] = None


class ChatRequest(BaseModel):
    messages: List[ChatMessageInput] = Field(..., min_length=1, max_length=50)
    system_instruction: Optional[str] = Field(default=None, max_length=16000)
    task_name: str = Field(default="chat", max_length=128)
    model: Optional[str] = None
    provider: Optional[Literal["ollama", "gemini"]] = None
    tools: Optional[List[Dict[str, Any]]] = None
    json_mode: bool = False
    json_schema: Optional[Dict[str, Any]] = None
    temperature: float = Field(default=0.5, ge=0.0, le=2.0)
    max_tokens: int = Field(default=2048, ge=16, le=8192)
    num_ctx: Optional[int] = Field(default=None, ge=512, le=32768)
    timeout_seconds: Optional[float] = Field(default=None, ge=2.0, le=300.0)
    use_cache: bool = True


class AsyncTaskRequest(BaseModel):
    task_type: Literal["generate", "generate_json"] = "generate"
    task_name: str = Field(default="async_task", max_length=128)
    prompt: str = Field(..., min_length=1, max_length=32000)
    system_instruction: Optional[str] = None
    model: Optional[str] = None
    provider: Optional[Literal["ollama", "gemini"]] = None
    temperature: float = Field(default=0.4, ge=0.0, le=2.0)
    max_tokens: int = Field(default=2048, ge=16, le=8192)
    json_mode: Optional[bool] = None
    json_schema: Optional[Dict[str, Any]] = None
    num_ctx: Optional[int] = Field(default=None, ge=512, le=32768)
    timeout_seconds: Optional[float] = Field(default=None, ge=2.0, le=300.0)
    use_cache: bool = True
    callback_url: Optional[str] = None


def _handle_gateway_error(exc: Exception) -> None:
    if isinstance(exc, QueueFullError):
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    if isinstance(exc, QueueTimeoutError):
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    if isinstance(exc, ProviderError):
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    raise HTTPException(status_code=500, detail=str(exc)) from exc


async def _infer_with_disconnect(request: Request, **infer_kwargs: Any) -> Dict[str, Any]:
    """Run gateway inference while cancelling immediately if the HTTP client disconnects."""
    infer_task = asyncio.create_task(ai_gateway_service.infer(**infer_kwargs))
    try:
        while not infer_task.done():
            done, _ = await asyncio.wait({infer_task}, timeout=0.5)
            if done:
                break
            if await request.is_disconnected():
                infer_task.cancel()
                raise HTTPException(status_code=499, detail="Client disconnected")
        return await infer_task
    except asyncio.CancelledError:
        infer_task.cancel()
        raise


@router.post("/generate")
async def generate_text(req: GenerateRequest, request: Request) -> Dict[str, Any]:
    try:
        return await _infer_with_disconnect(
            request,
            messages=[{"role": "user", "content": req.prompt}],
            task_name=req.task_name,
            mode="text",
            system_instruction=req.system_instruction,
            model=req.model,
            provider=req.provider,
            temperature=req.temperature,
            max_tokens=req.max_tokens,
            json_mode=False,
            num_ctx=req.num_ctx,
            timeout_seconds=req.timeout_seconds,
            use_cache=req.use_cache,
        )
    except HTTPException:
        raise
    except Exception as exc:
        _handle_gateway_error(exc)


@router.post("/generate-json")
async def generate_json(req: GenerateJsonRequest, request: Request) -> Dict[str, Any]:
    try:
        return await _infer_with_disconnect(
            request,
            messages=[{"role": "user", "content": req.prompt}],
            task_name=req.task_name,
            mode="json",
            system_instruction=req.system_instruction,
            model=req.model,
            provider=req.provider,
            temperature=req.temperature,
            max_tokens=req.max_tokens,
            json_mode=True,
            json_schema=req.json_schema,
            num_ctx=req.num_ctx,
            timeout_seconds=req.timeout_seconds,
            use_cache=req.use_cache,
        )
    except HTTPException:
        raise
    except Exception as exc:
        _handle_gateway_error(exc)


@router.post("/chat")
async def chat_completion(req: ChatRequest, request: Request) -> Dict[str, Any]:
    try:
        return await _infer_with_disconnect(
            request,
            messages=[m.model_dump(exclude_none=True) for m in req.messages],
            task_name=req.task_name,
            mode="chat",
            system_instruction=req.system_instruction,
            model=req.model,
            provider=req.provider,
            temperature=req.temperature,
            max_tokens=req.max_tokens,
            json_mode=req.json_mode,
            json_schema=req.json_schema,
            tools=req.tools,
            num_ctx=req.num_ctx,
            timeout_seconds=req.timeout_seconds,
            use_cache=req.use_cache,
        )
    except HTTPException:
        raise
    except Exception as exc:
        _handle_gateway_error(exc)


@router.post("/chat/stream")
async def chat_completion_stream(req: ChatRequest, request: Request):
    """Stream token-by-token chat completions via Server-Sent Events (SSE)."""
    messages = [m.model_dump(exclude_none=True) for m in req.messages]

    async def event_stream():
        try:
            async for event in ai_gateway_service.stream_chat(
                messages=messages,
                task_name=req.task_name,
                mode="chat",
                system_instruction=req.system_instruction,
                model=req.model,
                provider=req.provider,
                temperature=req.temperature,
                max_tokens=req.max_tokens,
                json_mode=req.json_mode,
                json_schema=req.json_schema,
                tools=req.tools,
                num_ctx=req.num_ctx,
                timeout_seconds=req.timeout_seconds,
                use_cache=req.use_cache,
            ):
                if await request.is_disconnected():
                    return
                yield f"data: {json.dumps(event, default=str)}\n\n"
        except asyncio.CancelledError:
            return
        except QueueFullError as exc:
            yield f"data: {json.dumps({'type': 'error', 'status_code': 429, 'detail': str(exc)})}\n\n"
        except QueueTimeoutError as exc:
            yield f"data: {json.dumps({'type': 'error', 'status_code': 503, 'detail': str(exc)})}\n\n"
        except ProviderError as exc:
            yield f"data: {json.dumps({'type': 'error', 'status_code': exc.status_code, 'detail': str(exc)})}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'status_code': 502, 'detail': str(exc)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/tasks")
async def submit_async_task(req: AsyncTaskRequest) -> Dict[str, Any]:
    """Queue an async AI inference task via RabbitMQ (with background fallback) and return task_id."""
    task_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    json_mode = req.json_mode if req.json_mode is not None else (req.task_type == "generate_json")

    req_dict = req.model_dump()
    req_dict["json_mode"] = json_mode

    initial_snapshot = {
        "task_id": task_id,
        "status": "queued",
        "task_type": req.task_type,
        "task_name": req.task_name,
        "provider": req.provider,
        "model": req.model,
        "prompt_preview": req.prompt[:200],
        "created_at": now.isoformat(),
        "updated_at": now.isoformat(),
    }
    gateway_cache.set(f"ai_gateway:task:{task_id}", initial_snapshot, ttl_seconds=3600)

    if is_db_available():
        try:
            with get_db_session() as db:
                db.add(
                    AITask(
                        task_id=task_id,
                        status="queued",
                        task_type=req.task_type,
                        task_name=req.task_name,
                        provider=req.provider,
                        model=req.model,
                        prompt_preview=req.prompt[:500],
                        request_payload=req_dict,
                        callback_url=req.callback_url,
                        created_at=now,
                        updated_at=now,
                    )
                )
                db.commit()
        except Exception:
            pass

    broker_msg = {
        "task_id": task_id,
        "task_type": req.task_type,
        "callback_url": req.callback_url,
        "request": req_dict,
    }
    published = await asyncio.to_thread(publish_ai_task, broker_msg)
    if not published:
        asyncio.create_task(process_ai_task(broker_msg))

    return {
        "task_id": task_id,
        "status": "queued",
        "dispatch_mode": "rabbitmq" if published else "async_background",
        "created_at": now.isoformat(),
    }


def _read_task_status(task_id: str) -> Optional[Dict[str, Any]]:
    cached = gateway_cache.get(f"ai_gateway:task:{task_id}")
    if cached is not None:
        return cached
    if is_db_available():
        try:
            with get_db_session() as db:
                row = db.query(AITask).filter(AITask.task_id == task_id).first()
                if row:
                    return {
                        "task_id": row.task_id,
                        "status": row.status,
                        "task_type": row.task_type,
                        "task_name": row.task_name,
                        "provider": row.provider,
                        "model": row.model,
                        "result_text": row.result_text,
                        "result_json": row.result_json,
                        "error": row.error,
                        "latency_ms": row.latency_ms,
                        "ttft_ms": row.ttft_ms,
                        "prompt_tokens": row.prompt_tokens,
                        "completion_tokens": row.completion_tokens,
                        "tokens_per_sec": row.tokens_per_sec,
                        "created_at": row.created_at.isoformat() if row.created_at else None,
                        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
                        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
                    }
        except Exception:
            pass
    return None


@router.get("/tasks/{task_id}")
async def get_async_task(task_id: str) -> Dict[str, Any]:
    task = _read_task_status(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="AI task not found")
    return task


@router.get("/tasks/{task_id}/events")
async def stream_async_task_events(task_id: str, request: Request):
    """Server-Sent Events stream for async AI inference task completion."""
    if not _read_task_status(task_id):
        raise HTTPException(status_code=404, detail="AI task not found")

    terminal = {"completed", "failed"}

    async def event_stream():
        try:
            while True:
                if await request.is_disconnected():
                    return
                state = _read_task_status(task_id)
                if not state:
                    yield f"data: {json.dumps({'error': 'Task not found'})}\n\n"
                    break
                yield f"data: {json.dumps(state, default=str)}\n\n"
                if state.get("status") in terminal:
                    break
                await asyncio.sleep(1.0)
        except asyncio.CancelledError:
            return

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
