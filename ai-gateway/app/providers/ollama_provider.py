import json
import logging
import re
import time
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple, Union

import httpx

from app.config import (
    AI_CPU_FALLBACK_NUM_CTX,
    AI_CPU_FALLBACK_ON_OOM,
    AI_DEFAULT_NUM_CTX,
    AI_MODEL_DEFAULT,
    AI_OLLAMA_KEEP_ALIVE,
    AI_OLLAMA_NUM_GPU,
    OLLAMA_BASE_URL,
)
from app.providers.base import (
    LLMProvider,
    ProviderError,
    ProviderRequest,
    ProviderResponse,
    ProviderToolCall,
)

logger = logging.getLogger("ai_gateway.ollama")

_VRAM_OOM_HINTS = (
    "out of memory",
    "cuda error",
    "cudamalloc",
    "unable to allocate",
    "vram",
    "llama runner process has terminated",
    "model requires more system memory",
)


def _escape_control_chars_in_strings(raw: str) -> str:
    """Escape raw newlines, carriage returns, and tabs inside JSON string literals."""
    out: List[str] = []
    in_string = False
    escaped = False
    for ch in raw:
        if in_string:
            if escaped:
                out.append(ch)
                escaped = False
            elif ch == "\\":
                out.append(ch)
                escaped = True
            elif ch == '"':
                out.append(ch)
                in_string = False
            elif ch == "\n":
                out.append("\\n")
            elif ch == "\r":
                out.append("\\r")
            elif ch == "\t":
                out.append("\\t")
            else:
                out.append(ch)
        else:
            if ch == '"':
                in_string = True
            out.append(ch)
    return "".join(out)


def _loads_tolerant(candidate: str) -> Optional[Any]:
    """Parse JSON tolerating literal newlines in strings, missing opening quotes on keys, and trailing commas."""
    for attempt_str in (
        candidate,
        re.sub(
            r",\s*([}\]])",
            r"\1",
            re.sub(
                r'([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)"\s*:',
                r'\1"\2":',
                _escape_control_chars_in_strings(candidate),
            ),
        ),
    ):
        try:
            return json.loads(attempt_str)
        except Exception:
            continue
    return None


def extract_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    """Extract and parse a JSON object from model output, tolerating markdown fences and minor syntax slips."""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    parsed = _loads_tolerant(cleaned)
    if isinstance(parsed, dict):
        return parsed

    start = cleaned.find("{")
    end = cleaned.rfind("}") + 1
    if start >= 0 and end > start:
        parsed = _loads_tolerant(cleaned[start:end])
        if isinstance(parsed, dict):
            return parsed
    return None


def extract_text_tool_calls(
    raw_text: str,
    valid_tool_names: Optional[set[str]] = None,
) -> tuple[List[ProviderToolCall], str]:
    """
    Recover tool calls when small Ollama models emit tool-call JSON inside
    `message.content` instead of structured `message.tool_calls`.
    """
    if not raw_text:
        return [], ""

    cleaned = raw_text.strip()
    cleaned_no_tag = re.sub(r"<\|python_tag\|>", "", cleaned).strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned_no_tag, re.IGNORECASE)
    candidate_text = fence_match.group(1).strip() if fence_match else cleaned_no_tag

    parsed: Any = None
    if candidate_text.startswith("{") or candidate_text.startswith("["):
        parsed = _loads_tolerant(candidate_text)
    if parsed is None:
        start = candidate_text.find("{")
        end = candidate_text.rfind("}") + 1
        if start >= 0 and end > start:
            parsed = _loads_tolerant(candidate_text[start:end])
            if isinstance(parsed, dict):
                candidate_prefix = candidate_text[:start].strip()
                candidate_suffix = candidate_text[end:].strip()
                remainder = "\n".join(p for p in (candidate_prefix, candidate_suffix) if p).strip()
            else:
                remainder = raw_text
        else:
            remainder = raw_text
    else:
        remainder = ""

    items = parsed if isinstance(parsed, list) else ([parsed] if isinstance(parsed, dict) else [])
    recovered: List[ProviderToolCall] = []
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        if not isinstance(name, str) or not name.strip():
            continue
        name = name.strip()
        if valid_tool_names is not None and name not in valid_tool_names:
            continue
        args = item.get("arguments")
        if args is None:
            args = item.get("parameters")
        if args is None:
            args = {k: v for k, v in item.items() if k not in ("name", "id", "type")}
        if isinstance(args, str):
            parsed_args = _loads_tolerant(args)
            args = parsed_args if isinstance(parsed_args, dict) else {}
        if not isinstance(args, dict):
            args = {}
        recovered.append(
            ProviderToolCall(
                name=name,
                arguments=args,
                id=f"text_call_{idx}",
            )
        )

    if not recovered:
        return [], raw_text
    return recovered, remainder


def _normalize_messages(
    messages: List[Dict[str, Any]],
    system_instruction: Optional[str],
    json_mode: bool,
) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    sys_parts: List[str] = []
    if system_instruction and system_instruction.strip():
        sys_parts.append(system_instruction.strip())
    if json_mode:
        sys_parts.append("Respond strictly with valid JSON only. Do not include markdown fences or extra commentary.")
    if sys_parts:
        normalized.append({"role": "system", "content": "\n\n".join(sys_parts)})

    for msg in messages:
        role = str(msg.get("role", "user")).lower()
        if role == "model":
            role = "assistant"
        elif role == "function":
            role = "tool"
        entry: Dict[str, Any] = {
            "role": role,
            "content": str(msg.get("content", "")),
        }
        if msg.get("tool_calls"):
            formatted_tcs = []
            for tc in msg["tool_calls"]:
                if isinstance(tc, dict) and "function" in tc:
                    formatted_tcs.append(tc)
                elif isinstance(tc, dict) and tc.get("name"):
                    formatted_tcs.append(
                        {
                            "function": {
                                "name": tc["name"],
                                "arguments": tc.get("arguments") or {},
                            }
                        }
                    )
            if formatted_tcs:
                entry["tool_calls"] = formatted_tcs
        if msg.get("tool_name"):
            entry["tool_name"] = msg["tool_name"]
        normalized.append(entry)
    return normalized


def _normalize_tools(tools: Optional[List[Dict[str, Any]]]) -> Optional[List[Dict[str, Any]]]:
    if not tools:
        return None
    normalized: List[Dict[str, Any]] = []
    for tool in tools:
        if tool.get("type") == "function" and isinstance(tool.get("function"), dict):
            normalized.append(tool)
        elif "name" in tool:
            normalized.append(
                {
                    "type": "function",
                    "function": {
                        "name": tool["name"],
                        "description": tool.get("description", ""),
                        "parameters": tool.get("parameters", {"type": "object", "properties": {}}),
                    },
                }
            )
    return normalized or None


def _is_vram_oom_error(message: str) -> bool:
    lower = message.lower()
    return any(hint in lower for hint in _VRAM_OOM_HINTS)


def parse_keep_alive(value: str) -> Union[int, str]:
    """Return int for numeric keep_alive values (e.g. -1, 0, 300) so Ollama doesn't treat them as duration strings."""
    cleaned = (value or "").strip()
    if not cleaned:
        return -1
    try:
        return int(cleaned)
    except ValueError:
        return cleaned


class OllamaProvider(LLMProvider):
    name = "ollama"

    def __init__(self, base_url: str = OLLAMA_BASE_URL):
        self.base_url = base_url.rstrip("/")
        self._client: Optional[httpx.AsyncClient] = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                limits=httpx.Limits(max_connections=20, max_keepalive_connections=10)
            )
        return self._client

    def _build_options(
        self,
        req: ProviderRequest,
        num_ctx_override: Optional[int] = None,
        num_gpu_override: Optional[int] = None,
    ) -> Dict[str, Any]:
        options: Dict[str, Any] = {
            "temperature": req.temperature,
            "num_predict": req.max_tokens,
            "num_ctx": num_ctx_override or req.num_ctx or AI_DEFAULT_NUM_CTX,
        }
        if num_gpu_override is not None:
            options["num_gpu"] = num_gpu_override
        elif AI_OLLAMA_NUM_GPU:
            try:
                options["num_gpu"] = int(AI_OLLAMA_NUM_GPU)
            except ValueError:
                pass
        return options

    def _build_chat_payload(
        self,
        model: str,
        req: ProviderRequest,
        stream: bool = False,
        num_ctx_override: Optional[int] = None,
        num_gpu_override: Optional[int] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "model": model,
            "messages": _normalize_messages(req.messages, req.system_instruction, req.json_mode),
            "stream": stream,
            "keep_alive": parse_keep_alive(AI_OLLAMA_KEEP_ALIVE),
            "options": self._build_options(req, num_ctx_override, num_gpu_override),
        }
        if req.json_mode:
            payload["format"] = req.json_schema if req.json_schema else "json"

        normalized_tools = _normalize_tools(req.tools)
        if normalized_tools:
            payload["tools"] = normalized_tools
        return payload

    async def _post_chat(
        self,
        client: httpx.AsyncClient,
        model: str,
        req: ProviderRequest,
        num_ctx_override: Optional[int] = None,
        num_gpu_override: Optional[int] = None,
    ) -> Dict[str, Any]:
        payload = self._build_chat_payload(
            model,
            req,
            stream=False,
            num_ctx_override=num_ctx_override,
            num_gpu_override=num_gpu_override,
        )
        resp = await client.post(
            f"{self.base_url}/api/chat",
            json=payload,
            timeout=req.timeout_seconds,
        )
        if resp.status_code != 200:
            raise ProviderError(
                f"Ollama HTTP {resp.status_code} for model '{model}': {resp.text[:300]}",
                status_code=resp.status_code,
                retryable=resp.status_code in (404, 408, 429) or resp.status_code >= 500,
            )
        return resp.json()

    @staticmethod
    def _build_provider_response(
        *,
        provider_name: str,
        model: str,
        text: str,
        raw_tool_calls: List[Dict[str, Any]],
        req: ProviderRequest,
        data: Dict[str, Any],
        latency_ms: float,
        offload_mode: str,
        ttft_ms_override: Optional[float] = None,
    ) -> ProviderResponse:
        tool_calls: List[ProviderToolCall] = []
        for idx, tc in enumerate(raw_tool_calls):
            fn = tc.get("function") or {}
            args = fn.get("arguments") or {}
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except Exception:
                    args = {"raw": args}
            if fn.get("name"):
                tool_calls.append(
                    ProviderToolCall(
                        name=fn["name"],
                        arguments=args if isinstance(args, dict) else {},
                        id=tc.get("id") or f"call_{idx}",
                    )
                )

        if not tool_calls and req.tools and text:
            valid_names = {
                (t.get("function") or {}).get("name") or t.get("name")
                for t in req.tools
                if isinstance(t, dict)
            }
            valid_names.discard(None)
            recovered_calls, cleaned_text = extract_text_tool_calls(
                text,
                valid_tool_names=valid_names or None,
            )
            if recovered_calls:
                logger.info(
                    "Recovered %d text-encoded tool call(s) from Ollama model '%s' output.",
                    len(recovered_calls),
                    model,
                )
                tool_calls = recovered_calls
                text = cleaned_text

        parsed_json: Optional[Dict[str, Any]] = None
        if req.json_mode and not tool_calls:
            parsed_json = extract_json_object(text)
            if parsed_json is None:
                raise ProviderError(
                    f"Ollama model '{model}' did not return valid JSON. Output preview: {text[:240]}",
                    status_code=502,
                    retryable=True,
                )

        prompt_tokens = int(data.get("prompt_eval_count") or 0)
        completion_tokens = int(data.get("eval_count") or 0)
        eval_ns = int(data.get("eval_duration") or 0)
        tokens_per_sec = round(completion_tokens / (eval_ns / 1e9), 2) if eval_ns > 0 and completion_tokens > 0 else None

        prompt_eval_ns = int(data.get("prompt_eval_duration") or 0)
        load_ns = int(data.get("load_duration") or 0)
        ttft_ms = ttft_ms_override
        if ttft_ms is None and (load_ns or prompt_eval_ns):
            ttft_ms = round((load_ns + prompt_eval_ns) / 1e6, 2)

        return ProviderResponse(
            provider=provider_name,
            model=data.get("model") or model,
            text=text,
            parsed_json=parsed_json,
            tool_calls=tool_calls,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            latency_ms=round(latency_ms, 2),
            ttft_ms=ttft_ms,
            tokens_per_sec=tokens_per_sec,
            finish_reason=data.get("done_reason") or ("stop" if data.get("done") else None),
            offload_mode=offload_mode,
        )

    async def generate(self, req: ProviderRequest) -> ProviderResponse:
        model = req.model or AI_MODEL_DEFAULT
        started = time.perf_counter()
        offload_mode = "auto"

        client = self._get_client()
        try:
            data = await self._post_chat(client, model, req)
        except ProviderError as first_err:
            if AI_CPU_FALLBACK_ON_OOM and _is_vram_oom_error(str(first_err)):
                logger.warning(
                    "VRAM exhaustion detected for model '%s'; retrying with CPU fallback (num_gpu=0, num_ctx=%s).",
                    model,
                    AI_CPU_FALLBACK_NUM_CTX,
                )
                offload_mode = "cpu_fallback"
                data = await self._post_chat(
                    client,
                    model,
                    req,
                    num_ctx_override=AI_CPU_FALLBACK_NUM_CTX,
                    num_gpu_override=0,
                )
            else:
                raise
        except httpx.TimeoutException as exc:
            raise ProviderError(
                f"Ollama request timed out after {req.timeout_seconds}s for model '{model}'",
                status_code=504,
                retryable=True,
            ) from exc
        except httpx.RequestError as exc:
            raise ProviderError(
                f"Ollama unreachable at {self.base_url}: {exc}",
                status_code=503,
                retryable=True,
            ) from exc

        latency_ms = (time.perf_counter() - started) * 1000
        message = data.get("message") or {}
        text = (message.get("content") or "").strip()
        raw_tool_calls = message.get("tool_calls") or []
        return self._build_provider_response(
            provider_name=self.name,
            model=model,
            text=text,
            raw_tool_calls=raw_tool_calls,
            req=req,
            data=data,
            latency_ms=latency_ms,
            offload_mode=offload_mode,
        )

    async def stream_chat(self, req: ProviderRequest) -> AsyncIterator[Dict[str, Any]]:
        """Stream chat tokens from Ollama `/api/chat` NDJSON with CPU fallback before first token."""
        model = req.model or AI_MODEL_DEFAULT
        started = time.perf_counter()
        client = self._get_client()

        async def _stream_once(
            *,
            offload_mode: str,
            num_ctx_override: Optional[int] = None,
            num_gpu_override: Optional[int] = None,
        ) -> AsyncIterator[Dict[str, Any]]:
            payload = self._build_chat_payload(
                model,
                req,
                stream=True,
                num_ctx_override=num_ctx_override,
                num_gpu_override=num_gpu_override,
            )
            text_parts: List[str] = []
            collected_tool_calls: List[Dict[str, Any]] = []
            final_data: Dict[str, Any] = {}
            first_token_ms: Optional[float] = None

            try:
                async with client.stream(
                    "POST",
                    f"{self.base_url}/api/chat",
                    json=payload,
                    timeout=req.timeout_seconds,
                ) as resp:
                    if resp.status_code != 200:
                        raw_body = (await resp.aread()).decode("utf-8", errors="replace")
                        raise ProviderError(
                            f"Ollama HTTP {resp.status_code} for model '{model}': {raw_body[:300]}",
                            status_code=resp.status_code,
                            retryable=resp.status_code in (404, 408, 429) or resp.status_code >= 500,
                        )

                    async for line in resp.aiter_lines():
                        stripped = (line or "").strip()
                        if not stripped:
                            continue
                        try:
                            chunk = json.loads(stripped)
                        except json.JSONDecodeError:
                            continue

                        if chunk.get("error"):
                            err_msg = str(chunk["error"])
                            raise ProviderError(
                                f"Ollama stream error for model '{model}': {err_msg}",
                                status_code=502,
                                retryable=True,
                            )

                        msg = chunk.get("message") or {}
                        delta = msg.get("content") or ""
                        if msg.get("tool_calls"):
                            collected_tool_calls.extend(msg["tool_calls"])
                        if delta:
                            if first_token_ms is None:
                                first_token_ms = round((time.perf_counter() - started) * 1000, 2)
                            text_parts.append(delta)
                            yield {"type": "token", "text": delta}

                        if chunk.get("done"):
                            final_data = chunk
                            break
            except httpx.TimeoutException as exc:
                raise ProviderError(
                    f"Ollama stream timed out after {req.timeout_seconds}s for model '{model}'",
                    status_code=504,
                    retryable=True,
                ) from exc
            except httpx.RequestError as exc:
                raise ProviderError(
                    f"Ollama unreachable at {self.base_url}: {exc}",
                    status_code=503,
                    retryable=True,
                ) from exc

            latency_ms = (time.perf_counter() - started) * 1000
            full_text = "".join(text_parts).strip()
            provider_resp = self._build_provider_response(
                provider_name=self.name,
                model=model,
                text=full_text,
                raw_tool_calls=collected_tool_calls,
                req=req,
                data=final_data,
                latency_ms=latency_ms,
                offload_mode=offload_mode,
                ttft_ms_override=first_token_ms,
            )
            yield {"type": "done", "response": provider_resp}

        emitted_any = False
        try:
            async for item in _stream_once(offload_mode="auto"):
                if item.get("type") == "token":
                    emitted_any = True
                yield item
        except ProviderError as first_err:
            if not emitted_any and AI_CPU_FALLBACK_ON_OOM and _is_vram_oom_error(str(first_err)):
                logger.warning(
                    "VRAM exhaustion detected during stream for '%s'; retrying with CPU fallback.",
                    model,
                )
                async for item in _stream_once(
                    offload_mode="cpu_fallback",
                    num_ctx_override=AI_CPU_FALLBACK_NUM_CTX,
                    num_gpu_override=0,
                ):
                    yield item
            else:
                raise

    async def list_models(self) -> List[Dict[str, Any]]:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{self.base_url}/api/tags")
            resp.raise_for_status()
            data = resp.json()
            return data.get("models") or []

    async def list_running(self) -> List[Dict[str, Any]]:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{self.base_url}/api/ps")
            resp.raise_for_status()
            data = resp.json()
            return data.get("models") or []

    async def health(self) -> Dict[str, Any]:
        started = time.perf_counter()
        try:
            models = await self.list_models()
            running = await self.list_running()
            latency_ms = round((time.perf_counter() - started) * 1000, 2)

            loaded_summary = []
            for rm in running:
                total_size = int(rm.get("size") or 0)
                vram_size = int(rm.get("size_vram") or 0)
                if total_size > 0 and vram_size >= total_size:
                    accel = "gpu"
                elif vram_size > 0:
                    accel = "hybrid_gpu_cpu"
                else:
                    accel = "cpu"
                loaded_summary.append(
                    {
                        "name": rm.get("name"),
                        "size_bytes": total_size,
                        "size_vram_bytes": vram_size,
                        "acceleration": accel,
                        "expires_at": rm.get("expires_at"),
                    }
                )

            return {
                "available": True,
                "base_url": self.base_url,
                "latency_ms": latency_ms,
                "available_models": [m.get("name") for m in models if m.get("name")],
                "model_details": [
                    {
                        "name": m.get("name"),
                        "size_bytes": m.get("size"),
                        "parameter_size": (m.get("details") or {}).get("parameter_size"),
                        "quantization_level": (m.get("details") or {}).get("quantization_level"),
                    }
                    for m in models
                ],
                "loaded_models": loaded_summary,
            }
        except Exception as exc:
            return {
                "available": False,
                "base_url": self.base_url,
                "latency_ms": None,
                "available_models": [],
                "loaded_models": [],
                "error": str(exc),
            }
