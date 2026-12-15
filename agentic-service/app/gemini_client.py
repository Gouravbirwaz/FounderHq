import os
import time
from typing import Any, Dict, List, Optional

from fastapi import HTTPException

from app import ai_gateway_client
from app.config import GEMINI_API_KEY
from app.models.audit import AgentAuditLog
from app.services.tool_service import ToolService


def get_api_key() -> str:
    # Kept for dependency compatibility across existing routers; AI Gateway manages provider credentials.
    return GEMINI_API_KEY or os.getenv("GEMINI_API_KEY", "") or "ai-gateway-managed"


async def log_agent_execution(
    event_type: str,
    name: str,
    version: str,
    inputs: Dict[str, Any],
    output: Optional[Any],
    latency_ms: float,
    error: Optional[str] = None,
):
    """Log the prompt or tool execution to the database asynchronously."""
    try:
        log = AgentAuditLog(
            event_type=event_type,
            name=name,
            version=version,
            inputs=inputs,
            output=output,
            latency_ms=latency_ms,
            error=error,
        )
        await log.insert()
    except Exception as e:
        print(f"[AuditLogger] Failed to write audit log to database: {e}")


async def call_gemini_api(
    prompt: str,
    system_instruction: str,
    api_key: str = None,
    prompt_name: Optional[str] = None,
    prompt_version: Optional[str] = None,
    max_tokens: int = 2048,
    num_ctx: Optional[int] = None,
) -> dict:
    """
    Executes a structured JSON LLM call through the centralized AI Gateway.
    Function name preserved for drop-in compatibility with existing routers.
    """
    start_time = time.perf_counter()
    try:
        res = await ai_gateway_client.generate_json(
            prompt=prompt,
            system_instruction=system_instruction,
            task_name=prompt_name or "griller_structured_call",
            temperature=0.7,
            max_tokens=max_tokens,
            num_ctx=num_ctx,
            use_cache=False,
        )
        latency_ms = (time.perf_counter() - start_time) * 1000
        parsed_json = res.get("parsed_json")
        if not isinstance(parsed_json, dict):
            raise HTTPException(status_code=502, detail="AI Gateway returned empty structured JSON.")

        await log_agent_execution(
            event_type="prompt_execution",
            name=prompt_name or "griller_structured_call",
            version=prompt_version or res.get("model", "N/A"),
            inputs={"prompt_length": len(prompt), "system_instruction_length": len(system_instruction)},
            output=parsed_json,
            latency_ms=latency_ms,
        )
        return parsed_json
    except HTTPException as exc:
        latency_ms = (time.perf_counter() - start_time) * 1000
        await log_agent_execution(
            event_type="prompt_execution",
            name=prompt_name or "griller_structured_call",
            version=prompt_version or "N/A",
            inputs={"prompt_length": len(prompt)},
            output=None,
            latency_ms=latency_ms,
            error=str(exc.detail),
        )
        raise
    except Exception as exc:
        latency_ms = (time.perf_counter() - start_time) * 1000
        await log_agent_execution(
            event_type="prompt_execution",
            name=prompt_name or "griller_structured_call",
            version=prompt_version or "N/A",
            inputs={"prompt_length": len(prompt)},
            output=None,
            latency_ms=latency_ms,
            error=str(exc),
        )
        raise HTTPException(status_code=502, detail=str(exc)) from exc


async def call_gemini_text(
    prompt: str,
    api_key: str = None,
    temperature: float = 0.7,
    max_output_tokens: int = 4096,
    prompt_name: Optional[str] = None,
    prompt_version: Optional[str] = None,
    enable_tools: bool = False,
) -> str:
    """
    Executes text generation (with optional sequential tool-calling loop) via the AI Gateway.
    """
    active_tools_defs: List[Dict[str, Any]] = []
    if enable_tools:
        try:
            active_tools_defs = ToolService.get_active_tools()
        except Exception as e:
            print(f"[AIGatewayClient] Error loading tools definitions: {e}")

    messages: List[Dict[str, Any]] = [{"role": "user", "content": prompt}]
    start_time = time.perf_counter()

    try:
        for _step in range(5):
            res = await ai_gateway_client.chat(
                messages=messages,
                task_name=prompt_name or "text_generation",
                tools=active_tools_defs if (enable_tools and active_tools_defs) else None,
                temperature=temperature,
                max_tokens=max_output_tokens,
                use_cache=not enable_tools,
            )

            tool_calls = res.get("tool_calls") or []
            if tool_calls:
                messages.append({"role": "assistant", "content": res.get("text") or ""})
                for tc in tool_calls:
                    tool_name = tc.get("name", "")
                    tool_args = tc.get("arguments") or {}
                    tool_start = time.perf_counter()
                    tool_error = None
                    try:
                        tool_result = ToolService.execute_tool(tool_name, tool_args)
                    except Exception as e:
                        tool_error = str(e)
                        tool_result = {"error": tool_error}

                    await log_agent_execution(
                        event_type="tool_execution",
                        name=tool_name or "unknown_tool",
                        version=ToolService.get_active_version(tool_name) if tool_name else "N/A",
                        inputs=tool_args,
                        output=tool_result,
                        latency_ms=(time.perf_counter() - tool_start) * 1000,
                        error=tool_error,
                    )
                    messages.append(
                        {
                            "role": "tool",
                            "tool_name": tool_name,
                            "content": str(tool_result),
                        }
                    )
                continue

            text_content = (res.get("text") or "").strip()
            latency_ms = (time.perf_counter() - start_time) * 1000
            await log_agent_execution(
                event_type="prompt_execution",
                name=prompt_name or "text_generation",
                version=prompt_version or res.get("model", "N/A"),
                inputs={"prompt_length": len(prompt), "enable_tools": enable_tools},
                output=text_content,
                latency_ms=latency_ms,
            )
            return text_content
    except Exception as exc:
        latency_ms = (time.perf_counter() - start_time) * 1000
        print(f"[AIGatewayClient] Text generation failed: {exc}")
        await log_agent_execution(
            event_type="prompt_execution",
            name=prompt_name or "text_generation",
            version=prompt_version or "N/A",
            inputs={"prompt_length": len(prompt), "enable_tools": enable_tools},
            output=None,
            latency_ms=latency_ms,
            error=str(exc),
        )

    return ""
