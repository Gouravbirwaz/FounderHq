import json
import time
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

import httpx

from app.config import GEMINI_API_KEY, GEMINI_MODELS
from app.providers.base import (
    LLMProvider,
    ProviderError,
    ProviderRequest,
    ProviderResponse,
    ProviderToolCall,
)
from app.providers.ollama_provider import extract_json_object


class GeminiProvider(LLMProvider):
    """Optional cloud fallback/hybrid provider using Gemini REST API."""

    name = "gemini"

    def __init__(self, api_key: str = GEMINI_API_KEY):
        self.api_key = api_key
        self._client: Optional[httpx.AsyncClient] = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                limits=httpx.Limits(max_connections=32, max_keepalive_connections=16)
            )
        return self._client

    @staticmethod
    def _build_request_body(req: ProviderRequest) -> Tuple[List[str], Dict[str, Any], Dict[str, Any]]:
        models_to_try = [req.model] if req.model and req.model.startswith("gemini") else GEMINI_MODELS
        contents = []
        for msg in req.messages:
            role = str(msg.get("role", "user")).lower()
            content_str = str(msg.get("content", ""))
            if role == "assistant":
                role = "model"
                if not content_str and msg.get("tool_calls"):
                    called = [
                        str((tc.get("function") or {}).get("name") or tc.get("name") or "")
                        for tc in (msg.get("tool_calls") or [])
                        if isinstance(tc, dict)
                    ]
                    content_str = f"Calling tool(s): {', '.join(c for c in called if c)}"
            elif role in ("tool", "function"):
                role = "user"
                tname = msg.get("tool_name") or "tool"
                content_str = f"[Tool Result from {tname}]:\n{content_str}"
            elif role == "system":
                continue
            if not content_str:
                continue
            contents.append({"role": role, "parts": [{"text": content_str}]})

        if not contents:
            contents = [{"role": "user", "parts": [{"text": ""}]}]

        gen_config: Dict[str, Any] = {
            "temperature": req.temperature,
            "maxOutputTokens": req.max_tokens,
        }
        if req.json_mode:
            gen_config["responseMimeType"] = "application/json"

        payload: Dict[str, Any] = {
            "contents": contents,
            "generationConfig": gen_config,
        }
        if req.system_instruction:
            payload["systemInstruction"] = {"parts": [{"text": req.system_instruction}]}

        if req.tools:
            decls = []
            for t in req.tools:
                if t.get("type") == "function" and isinstance(t.get("function"), dict):
                    decls.append(t["function"])
                elif "name" in t:
                    decls.append(t)
            if decls:
                payload["tools"] = [{"functionDeclarations": decls}]

        return models_to_try, gen_config, payload

    async def generate(self, req: ProviderRequest) -> ProviderResponse:
        if not self.api_key:
            raise ProviderError("GEMINI_API_KEY is not configured.", status_code=503, retryable=False)

        models_to_try, gen_config, payload = self._build_request_body(req)

        started = time.perf_counter()
        last_err = None
        client = self._get_client()
        for model in models_to_try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={self.api_key}"
            req_payload = dict(payload)
            if "2.5" in (model or ""):
                req_gen = dict(gen_config)
                req_gen["thinkingConfig"] = {"thinkingBudget": 0}
                req_payload["generationConfig"] = req_gen
            try:
                resp = await client.post(url, json=req_payload, timeout=req.timeout_seconds)
                if resp.status_code != 200:
                    retryable = resp.status_code in (408, 429) or resp.status_code >= 500
                    last_err = ProviderError(
                        f"Gemini ({model}) HTTP {resp.status_code}: {resp.text[:240]}",
                        status_code=resp.status_code,
                        retryable=retryable,
                    )
                    if not retryable:
                        break
                    continue
                data = resp.json()
                latency_ms = round((time.perf_counter() - started) * 1000, 2)
                parts = (data.get("candidates") or [{}])[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts if "text" in p).strip()

                tool_calls = []
                for idx, p in enumerate(parts):
                    if "functionCall" in p:
                        fc = p["functionCall"]
                        tool_calls.append(
                            ProviderToolCall(
                                name=fc.get("name", ""),
                                arguments=fc.get("args") or {},
                                id=f"gemini_call_{idx}",
                            )
                        )

                parsed_json = None
                if req.json_mode and not tool_calls:
                    parsed_json = extract_json_object(text)
                    if parsed_json is None:
                        raise ProviderError(
                            f"Gemini ({model}) returned invalid JSON: {text[:200]}",
                            status_code=502,
                        )

                usage = data.get("usageMetadata") or {}
                prompt_tokens = int(usage.get("promptTokenCount") or 0)
                completion_tokens = int(usage.get("candidatesTokenCount") or 0)
                total_tokens = int(usage.get("totalTokenCount") or (prompt_tokens + completion_tokens))
                return ProviderResponse(
                    provider=self.name,
                    model=model,
                    text=text,
                    parsed_json=parsed_json,
                    tool_calls=tool_calls,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                    latency_ms=latency_ms,
                    finish_reason="stop",
                    offload_mode="remote_api",
                )
            except ProviderError as pe:
                last_err = pe
            except Exception as exc:
                last_err = ProviderError(f"Gemini request failed: {exc}", status_code=502)

        raise last_err or ProviderError("All Gemini fallback models failed.", status_code=502)

    async def stream_chat(self, req: ProviderRequest) -> AsyncIterator[Dict[str, Any]]:
        """Stream chat tokens from Gemini `streamGenerateContent?alt=sse` endpoint."""
        if not self.api_key:
            raise ProviderError("GEMINI_API_KEY is not configured.", status_code=503, retryable=False)

        models_to_try, gen_config, payload = self._build_request_body(req)
        started = time.perf_counter()
        last_err: Optional[ProviderError] = None
        client = self._get_client()

        for model in models_to_try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse&key={self.api_key}"
            req_payload = dict(payload)
            if "2.5" in (model or ""):
                req_gen = dict(gen_config)
                req_gen["thinkingConfig"] = {"thinkingBudget": 0}
                req_payload["generationConfig"] = req_gen

            emitted_any = False
            text_parts: List[str] = []
            tool_calls: List[ProviderToolCall] = []
            prompt_tokens = 0
            completion_tokens = 0
            total_tokens = 0
            first_token_ms: Optional[float] = None

            try:
                async with client.stream("POST", url, json=req_payload, timeout=req.timeout_seconds) as resp:
                    if resp.status_code != 200:
                        raw_err = (await resp.aread()).decode("utf-8", errors="replace")
                        retryable = resp.status_code in (408, 429) or resp.status_code >= 500
                        last_err = ProviderError(
                            f"Gemini ({model}) HTTP {resp.status_code}: {raw_err[:240]}",
                            status_code=resp.status_code,
                            retryable=retryable,
                        )
                        if not retryable:
                            break
                        continue

                    async for line in resp.aiter_lines():
                        stripped = (line or "").strip()
                        if not stripped or not stripped.startswith("data:"):
                            continue
                        raw_json = stripped[5:].strip()
                        if not raw_json or raw_json == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(raw_json)
                        except json.JSONDecodeError:
                            continue

                        parts = (chunk.get("candidates") or [{}])[0].get("content", {}).get("parts", [])
                        for idx, p in enumerate(parts):
                            if "text" in p and p["text"]:
                                delta = p["text"]
                                if first_token_ms is None:
                                    first_token_ms = round((time.perf_counter() - started) * 1000, 2)
                                emitted_any = True
                                text_parts.append(delta)
                                yield {"type": "token", "text": delta}
                            elif "functionCall" in p:
                                fc = p["functionCall"]
                                tool_calls.append(
                                    ProviderToolCall(
                                        name=fc.get("name", ""),
                                        arguments=fc.get("args") or {},
                                        id=f"gemini_call_{len(tool_calls)}_{idx}",
                                    )
                                )

                        usage = chunk.get("usageMetadata")
                        if usage:
                            prompt_tokens = int(usage.get("promptTokenCount") or prompt_tokens)
                            completion_tokens = int(usage.get("candidatesTokenCount") or completion_tokens)
                            total_tokens = int(
                                usage.get("totalTokenCount") or (prompt_tokens + completion_tokens)
                            )

                full_text = "".join(text_parts).strip()
                latency_ms = round((time.perf_counter() - started) * 1000, 2)
                parsed_json = None
                if req.json_mode and not tool_calls:
                    parsed_json = extract_json_object(full_text)
                    if parsed_json is None:
                        raise ProviderError(
                            f"Gemini ({model}) returned invalid JSON: {full_text[:200]}",
                            status_code=502,
                        )

                yield {
                    "type": "done",
                    "response": ProviderResponse(
                        provider=self.name,
                        model=model,
                        text=full_text,
                        parsed_json=parsed_json,
                        tool_calls=tool_calls,
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                        total_tokens=total_tokens or (prompt_tokens + completion_tokens),
                        latency_ms=latency_ms,
                        ttft_ms=first_token_ms,
                        finish_reason="stop",
                        offload_mode="remote_api",
                    ),
                }
                return
            except ProviderError as pe:
                last_err = pe
                if emitted_any or not pe.retryable:
                    raise pe
            except Exception as exc:
                last_err = ProviderError(f"Gemini stream failed: {exc}", status_code=502)
                if emitted_any:
                    raise last_err from exc

        raise last_err or ProviderError("All Gemini fallback models failed.", status_code=502)

    async def list_models(self) -> List[Dict[str, Any]]:
        return [{"name": m, "provider": "gemini"} for m in GEMINI_MODELS]

    async def health(self) -> Dict[str, Any]:
        return {
            "available": bool(self.api_key),
            "configured_models": GEMINI_MODELS,
        }
