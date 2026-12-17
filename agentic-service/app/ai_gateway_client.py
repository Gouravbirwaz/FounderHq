"""
Centralized HTTP client for communicating with the FounderHQ AI Gateway microservice.
Replaces direct third-party LLM calls inside agentic-service.
"""
import asyncio
import json
import os
from typing import Any, AsyncIterator, Dict, List, Optional

import httpx

DEFAULT_GATEWAY_TIMEOUT = float(os.getenv("AI_GATEWAY_CLIENT_TIMEOUT", "150.0"))

_shared_client: Optional[httpx.AsyncClient] = None
_shared_client_loop: Optional[asyncio.AbstractEventLoop] = None


def _get_client() -> httpx.AsyncClient:
    global _shared_client, _shared_client_loop
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    if (
        _shared_client is None
        or _shared_client.is_closed
        or (_shared_client_loop is not None and current_loop is not _shared_client_loop)
        or (_shared_client_loop is not None and _shared_client_loop.is_closed())
    ):
        _shared_client = httpx.AsyncClient(
            limits=httpx.Limits(max_connections=32, max_keepalive_connections=16)
        )
        _shared_client_loop = current_loop
    return _shared_client


def _candidate_base_urls() -> List[str]:
    configured = os.getenv("AI_GATEWAY_URL", "http://ai-gateway:8006").rstrip("/")
    urls: List[str] = []
    if "localhost" in configured:
        urls.append(configured.replace("localhost", "127.0.0.1"))
    if configured not in urls:
        urls.append(configured)
    if "ai-gateway" in configured and "http://127.0.0.1:8006" not in urls:
        urls.append("http://127.0.0.1:8006")
    return urls


async def _post_gateway(path: str, payload: Dict[str, Any], timeout: float) -> Dict[str, Any]:
    last_exc: Optional[Exception] = None
    client = _get_client()
    for base_url in _candidate_base_urls():
        try:
            resp = await client.post(f"{base_url}{path}", json=payload, timeout=timeout)
            if resp.status_code == 200:
                return resp.json()
            last_exc = RuntimeError(f"AI Gateway {path} returned HTTP {resp.status_code}: {resp.text[:300]}")
            # Gateway responded with an HTTP status — do not replay the same inference on another host alias
            break
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            last_exc = exc
            continue
        except httpx.TimeoutException as exc:
            # Read/write/pool timeout means the gateway already accepted the request; retrying duplicates GPU work
            raise RuntimeError(f"AI Gateway {path} timed out after {timeout}s") from exc
    if last_exc:
        raise last_exc
    raise RuntimeError("AI Gateway request failed with no response.")


async def generate_text(
    *,
    prompt: str,
    task_name: str = "default",
    system_instruction: Optional[str] = None,
    model: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 2048,
    use_cache: bool = True,
    timeout_seconds: float = DEFAULT_GATEWAY_TIMEOUT,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "prompt": prompt,
        "task_name": task_name,
        "system_instruction": system_instruction,
        "model": model,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "use_cache": use_cache,
        "timeout_seconds": min(timeout_seconds, 240.0),
    }
    return await _post_gateway("/api/v1/gateway/generate", payload, timeout_seconds)


async def generate_json(
    *,
    prompt: str,
    task_name: str = "default_json",
    system_instruction: Optional[str] = None,
    model: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 2048,
    num_ctx: Optional[int] = None,
    json_schema: Optional[Dict[str, Any]] = None,
    use_cache: bool = True,
    timeout_seconds: float = DEFAULT_GATEWAY_TIMEOUT,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "prompt": prompt,
        "task_name": task_name,
        "system_instruction": system_instruction,
        "model": model,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "num_ctx": num_ctx,
        "json_schema": json_schema,
        "use_cache": use_cache,
        "timeout_seconds": min(timeout_seconds, 240.0),
    }
    return await _post_gateway("/api/v1/gateway/generate-json", payload, timeout_seconds)


async def chat(
    *,
    messages: List[Dict[str, Any]],
    task_name: str = "chat",
    system_instruction: Optional[str] = None,
    model: Optional[str] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
    json_mode: bool = False,
    temperature: float = 0.5,
    max_tokens: int = 2048,
    use_cache: bool = True,
    timeout_seconds: float = DEFAULT_GATEWAY_TIMEOUT,
) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "messages": messages,
        "task_name": task_name,
        "system_instruction": system_instruction,
        "model": model,
        "tools": tools,
        "json_mode": json_mode,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "use_cache": use_cache,
        "timeout_seconds": min(timeout_seconds, 240.0),
    }
    return await _post_gateway("/api/v1/gateway/chat", payload, timeout_seconds)


async def stream_chat(
    *,
    messages: List[Dict[str, Any]],
    task_name: str = "chat",
    system_instruction: Optional[str] = None,
    model: Optional[str] = None,
    tools: Optional[List[Dict[str, Any]]] = None,
    json_mode: bool = False,
    temperature: float = 0.5,
    max_tokens: int = 2048,
    use_cache: bool = True,
    timeout_seconds: float = DEFAULT_GATEWAY_TIMEOUT,
) -> AsyncIterator[Dict[str, Any]]:
    """Stream SSE events (`token`, `done`, `error`) from AI Gateway `/api/v1/gateway/chat/stream`."""
    payload: Dict[str, Any] = {
        "messages": messages,
        "task_name": task_name,
        "system_instruction": system_instruction,
        "model": model,
        "tools": tools,
        "json_mode": json_mode,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "use_cache": use_cache,
        "timeout_seconds": min(timeout_seconds, 240.0),
    }

    last_exc: Optional[Exception] = None
    client = _get_client()
    for base_url in _candidate_base_urls():
        try:
            async with client.stream(
                "POST",
                f"{base_url}/api/v1/gateway/chat/stream",
                json=payload,
                timeout=timeout_seconds,
            ) as resp:
                if resp.status_code != 200:
                    raw = (await resp.aread()).decode("utf-8", errors="replace")
                    last_exc = RuntimeError(
                        f"AI Gateway /api/v1/gateway/chat/stream returned HTTP {resp.status_code}: {raw[:300]}"
                    )
                    break

                async for line in resp.aiter_lines():
                    stripped = (line or "").strip()
                    if not stripped or not stripped.startswith("data:"):
                        continue
                    data_str = stripped[5:].strip()
                    if not data_str:
                        continue
                    try:
                        event = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue
                    if event.get("type") == "error":
                        raise RuntimeError(event.get("detail") or "AI Gateway stream error")
                    yield event
                return
        except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
            last_exc = exc
            continue
        except httpx.TimeoutException as exc:
            raise RuntimeError(f"AI Gateway /chat/stream timed out after {timeout_seconds}s") from exc

    if last_exc:
        raise last_exc
    raise RuntimeError("AI Gateway stream failed with no response.")


async def gateway_health(timeout: float = 3.0) -> Dict[str, Any]:
    async with httpx.AsyncClient(timeout=timeout) as client:
        for base_url in _candidate_base_urls():
            try:
                resp = await client.get(f"{base_url}/health")
                if resp.status_code == 200:
                    return resp.json()
            except Exception:
                continue
    return {"status": "offline", "service": "ai-gateway"}
