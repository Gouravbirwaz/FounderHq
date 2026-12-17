import logging
import time
from typing import Any, AsyncIterator, Dict, List, Optional

from app.cache import gateway_cache
from app.config import (
    AI_CACHE_ENABLED,
    AI_CACHE_MAX_TEMPERATURE,
    AI_CACHE_TTL_SECONDS,
    AI_ENABLE_GEMINI_FAILOVER,
    AI_FALLBACK_MODELS,
    AI_FAST_GRILLER_USE_GEMINI,
    AI_MODEL_CHAT,
    AI_MODEL_DEFAULT,
    AI_MODEL_JSON,
    AI_MODEL_PLANNING,
    AI_PROVIDER,
    AI_REQUEST_TIMEOUT_SECONDS,
    AI_TASK_MODEL_OVERRIDES,
    AI_TASK_PROVIDER_OVERRIDES,
    GEMINI_API_KEY,
)
from app.gateway.concurrency import InferenceLimiter
from app.gateway.metrics import metrics_tracker
from app.providers.base import ProviderError, ProviderRequest, ProviderResponse
from app.providers.gemini_provider import GeminiProvider
from app.providers.ollama_provider import OllamaProvider

logger = logging.getLogger("ai_gateway.service")


class AIGatewayService:
    """
    Centralized AI Gateway orchestrating model selection, prompt caching,
    bounded GPU concurrency, timeouts, failover, and telemetry.
    """

    def __init__(
        self,
        ollama_provider: Optional[OllamaProvider] = None,
        gemini_provider: Optional[GeminiProvider] = None,
        limiter: Optional[InferenceLimiter] = None,
    ):
        self.ollama = ollama_provider or OllamaProvider()
        self.gemini = gemini_provider or GeminiProvider()
        self.limiter = limiter or InferenceLimiter()
        self._ollama_models_cache: List[str] = []
        self._ollama_models_cached_at: float = 0.0

    async def _get_available_ollama_models(self) -> List[str]:
        now = time.monotonic()
        if self._ollama_models_cache and (now - self._ollama_models_cached_at) < 30.0:
            return self._ollama_models_cache
        try:
            raw = await self.ollama.list_models()
            if isinstance(raw, list):
                names = [str(m.get("name")) for m in raw if isinstance(m, dict) and m.get("name")]
                if names:
                    self._ollama_models_cache = names
                    self._ollama_models_cached_at = now
                    return names
        except Exception:
            pass
        return []

    def resolve_provider_name(self, task_name: str, requested_provider: Optional[str]) -> str:
        if requested_provider and requested_provider.lower() in ("ollama", "gemini"):
            return requested_provider.lower()
        if task_name in AI_TASK_PROVIDER_OVERRIDES:
            override = AI_TASK_PROVIDER_OVERRIDES[task_name].lower()
            if override in ("ollama", "gemini"):
                return override
        if AI_PROVIDER == "gemini":
            return "gemini"
        if AI_FAST_GRILLER_USE_GEMINI and GEMINI_API_KEY and task_name.lower().startswith("griller"):
            return "gemini"
        return "ollama"

    def resolve_model_candidates(
        self,
        *,
        provider_name: str,
        task_name: str,
        mode: str,
        requested_model: Optional[str],
        available_ollama_models: Optional[List[str]] = None,
    ) -> List[Optional[str]]:
        if provider_name == "gemini":
            return [requested_model] if requested_model else [None]

        primary = requested_model or AI_TASK_MODEL_OVERRIDES.get(task_name)
        if not primary:
            if mode == "json":
                primary = AI_MODEL_JSON
            elif mode == "chat":
                primary = AI_MODEL_CHAT
            elif "plan" in task_name.lower() or "supervisor" in task_name.lower():
                primary = AI_MODEL_PLANNING
            else:
                primary = AI_MODEL_DEFAULT

        candidates = [primary]
        for fb in AI_FALLBACK_MODELS:
            if fb not in candidates:
                candidates.append(fb)

        if available_ollama_models:
            installed_set = set(available_ollama_models)
            filtered = [c for c in candidates if c in installed_set]
            for avail in available_ollama_models:
                if avail not in filtered:
                    filtered.append(avail)
            if filtered:
                return filtered
        return candidates

    def _can_cache(
        self,
        *,
        use_cache: bool,
        temperature: float,
        tools: Optional[List[Dict[str, Any]]],
    ) -> bool:
        return (
            AI_CACHE_ENABLED
            and use_cache
            and not tools
            and temperature <= AI_CACHE_MAX_TEMPERATURE
        )

    async def infer(
        self,
        *,
        messages: List[Dict[str, Any]],
        task_name: str = "default",
        mode: str = "text",
        system_instruction: Optional[str] = None,
        model: Optional[str] = None,
        provider: Optional[str] = None,
        temperature: float = 0.4,
        max_tokens: int = 2048,
        json_mode: bool = False,
        json_schema: Optional[Dict[str, Any]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        num_ctx: Optional[int] = None,
        timeout_seconds: Optional[float] = None,
        use_cache: bool = True,
    ) -> Dict[str, Any]:
        provider_name = self.resolve_provider_name(task_name, provider)
        available_ollama = await self._get_available_ollama_models() if provider_name == "ollama" else []
        candidates = self.resolve_model_candidates(
            provider_name=provider_name,
            task_name=task_name,
            mode=mode,
            requested_model=model,
            available_ollama_models=available_ollama,
        )
        effective_timeout = timeout_seconds or AI_REQUEST_TIMEOUT_SECONDS
        deadline = time.monotonic() + effective_timeout
        # Cap Ollama candidate chain to at most 2 models so a single request never stalls across many models
        if provider_name == "ollama" and len(candidates) > 2:
            candidates = candidates[:2]
        cache_eligible = self._can_cache(use_cache=use_cache, temperature=temperature, tools=tools)

        cache_key = None
        if cache_eligible:
            cache_key = gateway_cache.build_key(
                {
                    "provider": provider_name,
                    "model": candidates[0],
                    "mode": mode,
                    "system": system_instruction or "",
                    "messages": messages,
                    "json_mode": json_mode,
                    "json_schema": json_schema,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
            )
            cached_val = gateway_cache.get(cache_key)
            if cached_val is not None:
                cached_resp = dict(cached_val)
                cached_resp["cached"] = True
                metrics_tracker.record(
                    task_name=task_name,
                    provider=cached_resp.get("provider", provider_name),
                    model=cached_resp.get("model", str(candidates[0])),
                    mode=mode,
                    cached=True,
                    success=True,
                    latency_ms=0.5,
                    prompt_tokens=cached_resp.get("prompt_tokens"),
                    completion_tokens=cached_resp.get("completion_tokens"),
                )
                return cached_resp

        last_error: Optional[Exception] = None

        async def _run_provider_candidates(target_provider_name: str, target_candidates: List[Optional[str]]) -> Optional[Dict[str, Any]]:
            nonlocal last_error
            target_provider = self.gemini if target_provider_name == "gemini" else self.ollama
            for candidate_model in target_candidates:
                remaining = deadline - time.monotonic()
                if remaining <= 1.5:
                    if last_error is None:
                        last_error = ProviderError(
                            f"Request deadline ({effective_timeout:.0f}s) exhausted before trying '{candidate_model}'.",
                            status_code=504,
                            retryable=False,
                        )
                    break
                req = ProviderRequest(
                    messages=messages,
                    model=candidate_model,
                    system_instruction=system_instruction,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    json_mode=json_mode,
                    json_schema=json_schema,
                    tools=tools,
                    num_ctx=num_ctx,
                    timeout_seconds=remaining,
                )
                try:
                    resp: ProviderResponse = await target_provider.generate(req)
                    payload = self._serialize_response(resp, cached=False)
                    if cache_eligible and cache_key and not resp.tool_calls:
                        gateway_cache.set(cache_key, payload, ttl_seconds=AI_CACHE_TTL_SECONDS)

                    metrics_tracker.record(
                        task_name=task_name,
                        provider=resp.provider,
                        model=resp.model,
                        mode=mode,
                        cached=False,
                        success=True,
                        latency_ms=resp.latency_ms,
                        ttft_ms=resp.ttft_ms,
                        prompt_tokens=resp.prompt_tokens,
                        completion_tokens=resp.completion_tokens,
                        tokens_per_sec=resp.tokens_per_sec,
                    )
                    return payload
                except ProviderError as exc:
                    last_error = exc
                    logger.warning(
                        "[AIGateway] Provider '%s' model '%s' failed for task '%s': %s",
                        target_provider_name,
                        candidate_model,
                        task_name,
                        exc,
                    )
                    if not exc.retryable:
                        break
            return None

        if provider_name == "gemini":
            # Cloud Gemini calls do not touch local 4 GB VRAM; do not block behind local GPU queue.
            result = await _run_provider_candidates("gemini", candidates)
            if result is not None:
                return result
            # Fallback to local Ollama if Gemini fails
            fallback_ollama = await self._get_available_ollama_models()
            if fallback_ollama:
                ollama_candidates = self.resolve_model_candidates(
                    provider_name="ollama",
                    task_name=task_name,
                    mode=mode,
                    requested_model=None,
                    available_ollama_models=fallback_ollama,
                )[:2]
                queue_budget = max(0.5, deadline - time.monotonic())
                async with self.limiter.acquire(timeout_override=queue_budget):
                    result = await _run_provider_candidates("ollama", ollama_candidates)
                    if result is not None:
                        return result
        else:
            queue_budget = max(0.5, deadline - time.monotonic())
            async with self.limiter.acquire(timeout_override=queue_budget):
                result = await _run_provider_candidates("ollama", candidates)
                if result is not None:
                    return result

            # Optional Gemini failover outside the local GPU semaphore
            if AI_ENABLE_GEMINI_FAILOVER and GEMINI_API_KEY:
                try:
                    logger.warning("[AIGateway] Failing over task '%s' from Ollama to Gemini.", task_name)
                    result = await _run_provider_candidates("gemini", [None])
                    if result is not None:
                        return result
                except Exception as exc:
                    last_error = exc

        err_text = str(last_error) if last_error else "Inference failed"
        metrics_tracker.record(
            task_name=task_name,
            provider=provider_name,
            model=str(candidates[0] or "default"),
            mode=mode,
            cached=False,
            success=False,
            latency_ms=0.0,
            error=err_text,
        )
        if isinstance(last_error, ProviderError):
            raise last_error
        raise ProviderError(err_text, status_code=502)

    async def stream_chat(
        self,
        *,
        messages: List[Dict[str, Any]],
        task_name: str = "chat",
        mode: str = "chat",
        system_instruction: Optional[str] = None,
        model: Optional[str] = None,
        provider: Optional[str] = None,
        temperature: float = 0.5,
        max_tokens: int = 2048,
        json_mode: bool = False,
        json_schema: Optional[Dict[str, Any]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        num_ctx: Optional[int] = None,
        timeout_seconds: Optional[float] = None,
        use_cache: bool = True,
    ) -> AsyncIterator[Dict[str, Any]]:
        """Stream chat tokens from the selected provider with bounded concurrency and failover."""
        provider_name = self.resolve_provider_name(task_name, provider)
        available_ollama = await self._get_available_ollama_models() if provider_name == "ollama" else []
        candidates = self.resolve_model_candidates(
            provider_name=provider_name,
            task_name=task_name,
            mode=mode,
            requested_model=model,
            available_ollama_models=available_ollama,
        )

        effective_timeout = float(timeout_seconds or AI_REQUEST_TIMEOUT_SECONDS)
        deadline = time.monotonic() + effective_timeout
        if provider_name == "ollama" and len(candidates) > 2:
            candidates = candidates[:2]

        cache_eligible = self._can_cache(use_cache=use_cache, temperature=temperature, tools=tools)
        cache_key = None
        if cache_eligible:
            cache_key = gateway_cache.build_key(
                {
                    "provider": provider_name,
                    "model": candidates[0],
                    "mode": mode,
                    "system": system_instruction or "",
                    "messages": messages,
                    "json_mode": json_mode,
                    "json_schema": json_schema,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
            )
            cached_val = gateway_cache.get(cache_key)
            if cached_val is not None:
                cached_resp = dict(cached_val)
                cached_resp["cached"] = True
                metrics_tracker.record(
                    task_name=task_name,
                    provider=cached_resp.get("provider", provider_name),
                    model=cached_resp.get("model", str(candidates[0])),
                    mode=mode,
                    cached=True,
                    success=True,
                    latency_ms=0.5,
                    prompt_tokens=cached_resp.get("prompt_tokens"),
                    completion_tokens=cached_resp.get("completion_tokens"),
                )
                cached_text = cached_resp.get("text") or ""
                if cached_text:
                    yield {"type": "token", "text": cached_text}
                yield {"type": "done", **cached_resp}
                return

        last_error: Optional[Exception] = None

        async def _stream_provider_candidates(
            target_provider_name: str,
            target_candidates: List[Optional[str]],
        ) -> AsyncIterator[Dict[str, Any]]:
            nonlocal last_error
            target_provider = self.gemini if target_provider_name == "gemini" else self.ollama
            for candidate_model in target_candidates:
                remaining = deadline - time.monotonic()
                if remaining <= 1.5:
                    if last_error is None:
                        last_error = ProviderError(
                            f"Request deadline ({effective_timeout:.0f}s) exhausted before trying '{candidate_model}'.",
                            status_code=504,
                            retryable=False,
                        )
                    break
                req = ProviderRequest(
                    messages=messages,
                    model=candidate_model,
                    system_instruction=system_instruction,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    json_mode=json_mode,
                    json_schema=json_schema,
                    tools=tools,
                    num_ctx=num_ctx,
                    timeout_seconds=remaining,
                )
                emitted_any = False
                try:
                    async for ev in target_provider.stream_chat(req):
                        if ev.get("type") == "token":
                            emitted_any = True
                            yield ev
                        elif ev.get("type") == "done":
                            resp: ProviderResponse = ev["response"]
                            payload = self._serialize_response(resp, cached=False)
                            if cache_eligible and cache_key and not resp.tool_calls:
                                gateway_cache.set(cache_key, payload, ttl_seconds=AI_CACHE_TTL_SECONDS)
                            metrics_tracker.record(
                                task_name=task_name,
                                provider=resp.provider,
                                model=resp.model,
                                mode=mode,
                                cached=False,
                                success=True,
                                latency_ms=resp.latency_ms,
                                ttft_ms=resp.ttft_ms,
                                prompt_tokens=resp.prompt_tokens,
                                completion_tokens=resp.completion_tokens,
                                tokens_per_sec=resp.tokens_per_sec,
                            )
                            yield {"type": "done", **payload}
                            return
                except ProviderError as exc:
                    last_error = exc
                    logger.warning(
                        "[AIGateway] Stream provider '%s' model '%s' failed for task '%s': %s",
                        target_provider_name,
                        candidate_model,
                        task_name,
                        exc,
                    )
                    if emitted_any or not exc.retryable:
                        raise exc

        completed = False
        if provider_name == "gemini":
            async for ev in _stream_provider_candidates("gemini", candidates):
                yield ev
                if ev.get("type") == "done":
                    completed = True
            if completed:
                return
            fallback_ollama = await self._get_available_ollama_models()
            if fallback_ollama:
                ollama_candidates = self.resolve_model_candidates(
                    provider_name="ollama",
                    task_name=task_name,
                    mode=mode,
                    requested_model=None,
                    available_ollama_models=fallback_ollama,
                )[:2]
                queue_budget = max(0.5, deadline - time.monotonic())
                async with self.limiter.acquire(timeout_override=queue_budget):
                    async for ev in _stream_provider_candidates("ollama", ollama_candidates):
                        yield ev
                        if ev.get("type") == "done":
                            completed = True
                    if completed:
                        return
        else:
            queue_budget = max(0.5, deadline - time.monotonic())
            async with self.limiter.acquire(timeout_override=queue_budget):
                async for ev in _stream_provider_candidates("ollama", candidates):
                    yield ev
                    if ev.get("type") == "done":
                        completed = True
            if completed:
                return

            if AI_ENABLE_GEMINI_FAILOVER and GEMINI_API_KEY:
                try:
                    logger.warning("[AIGateway] Streaming failover for task '%s' from Ollama to Gemini.", task_name)
                    async for ev in _stream_provider_candidates("gemini", [None]):
                        yield ev
                        if ev.get("type") == "done":
                            completed = True
                    if completed:
                        return
                except Exception as exc:
                    last_error = exc

        err_text = str(last_error) if last_error else "Streaming inference failed"
        metrics_tracker.record(
            task_name=task_name,
            provider=provider_name,
            model=str(candidates[0] or "default"),
            mode=mode,
            cached=False,
            success=False,
            latency_ms=0.0,
            error=err_text,
        )
        if isinstance(last_error, ProviderError):
            raise last_error
        raise ProviderError(err_text, status_code=502)

    @staticmethod
    def _serialize_response(resp: ProviderResponse, cached: bool) -> Dict[str, Any]:
        return {
            "provider": resp.provider,
            "model": resp.model,
            "text": resp.text,
            "parsed_json": resp.parsed_json,
            "tool_calls": [
                {"id": tc.id, "name": tc.name, "arguments": tc.arguments}
                for tc in resp.tool_calls
            ],
            "prompt_tokens": resp.prompt_tokens,
            "completion_tokens": resp.completion_tokens,
            "total_tokens": resp.total_tokens,
            "latency_ms": resp.latency_ms,
            "ttft_ms": resp.ttft_ms,
            "tokens_per_sec": resp.tokens_per_sec,
            "finish_reason": resp.finish_reason,
            "offload_mode": resp.offload_mode,
            "cached": cached,
        }


ai_gateway_service = AIGatewayService()
