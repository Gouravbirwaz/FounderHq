import os
import json
import time
import httpx
from datetime import datetime
from typing import Optional, List, Dict, Any
from fastapi import HTTPException
from app.config import GEMINI_API_KEY
from app.models.audit import AgentAuditLog
from app.services.tool_service import ToolService

GEMINI_MODEL = "gemini-2.5-flash"

def get_api_key() -> str:
    if not GEMINI_API_KEY:
        raise HTTPException(
            status_code=400,
            detail="Gemini API Key is not configured on the server. Please configure GEMINI_API_KEY in your environment."
        )
    return GEMINI_API_KEY

async def log_agent_execution(
    event_type: str,
    name: str,
    version: str,
    inputs: Dict[str, Any],
    output: Optional[Any],
    latency_ms: float,
    error: Optional[str] = None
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
            error=error
        )
        await log.insert()
    except Exception as e:
        # Prevent logging errors from crashing the main service execution
        print(f"[AuditLogger] Failed to write audit log to database: {e}")

async def call_gemini_api(
    prompt: str, 
    system_instruction: str, 
    api_key: str = None,
    prompt_name: Optional[str] = None,
    prompt_version: Optional[str] = None
) -> dict:
    """
    Calls Gemini API with structured JSON output requirements.
    Audits the call with latency and response tracing.
    """
    key = api_key or get_api_key()
    headers = {
        "Content-Type": "application/json"
    }
    
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt}
                ]
            }
        ],
        "systemInstruction": {
            "parts": [
                {"text": system_instruction}
            ]
        },
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.7,
            "maxOutputTokens": 2048
        }
    }
    
    start_time = time.time()
    response_text = ""
    error_msg = None
    
    models_to_try = [GEMINI_MODEL, "gemini-2.0-flash-lite", "gemini-flash-latest"]
    
    async with httpx.AsyncClient() as client:
        last_exception = None
        for model in models_to_try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
            try:
                response = await client.post(url, json=payload, headers=headers, timeout=45.0)
                latency_ms = (time.time() - start_time) * 1000
                
                if response.status_code != 200:
                    print(f"[Gemini] Model {model} returned status {response.status_code}: {response.text}")
                    last_exception = HTTPException(status_code=response.status_code, detail=f"Gemini API ({model}) returned status {response.status_code}: {response.text}")
                    continue
                    
                result = response.json()
                try:
                    parts = result["candidates"][0]["content"]["parts"]
                    response_text = "".join([p.get("text", "") for p in parts if "text" in p]).strip()
                    parsed_json = json.loads(response_text)
                    
                    # Async logging
                    await log_agent_execution(
                        event_type="prompt_execution",
                        name=prompt_name or "griller_structured_call",
                        version=prompt_version or "N/A",
                        inputs={"prompt_length": len(prompt), "system_instruction_length": len(system_instruction)},
                        output=parsed_json,
                        latency_ms=latency_ms
                    )
                    return parsed_json
                except Exception as e:
                    error_msg = f"Failed to parse structured JSON from Gemini ({model}). Response text: {response_text}. Error: {str(e)}"
                    last_exception = HTTPException(status_code=500, detail=error_msg)
                    break
            except Exception as e:
                last_exception = e
                continue
                
        latency_ms = (time.time() - start_time) * 1000
        error_msg = error_msg or str(last_exception)
        await log_agent_execution(
            event_type="prompt_execution",
            name=prompt_name or "griller_structured_call",
            version=prompt_version or "N/A",
            inputs={"prompt_length": len(prompt)},
            output=None,
            latency_ms=latency_ms,
            error=error_msg
        )
        if isinstance(last_exception, HTTPException):
            raise last_exception
        raise HTTPException(status_code=500, detail=error_msg)

async def call_gemini_text(
    prompt: str, 
    api_key: str = None, 
    temperature: float = 0.7, 
    max_output_tokens: int = 4096,
    prompt_name: Optional[str] = None,
    prompt_version: Optional[str] = None,
    enable_tools: bool = False
) -> str:
    """
    Calls Gemini API for text generation.
    Supports a dynamic agent execution loop for Function Calling/Tool calling if enable_tools=True.
    """
    key = api_key or get_api_key()
    headers = {
        "Content-Type": "application/json"
    }
    
    # Load active tools if tools are enabled
    active_tools_defs = []
    if enable_tools:
        try:
            active_tools_defs = ToolService.get_active_tools()
        except Exception as e:
            print(f"[GeminiClient] Error loading tools definitions: {e}")

    # Build initial message content
    contents = [
        {
            "role": "user",
            "parts": [
                {"text": prompt}
            ]
        }
    ]
    
    payload = {
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens
        }
    }
    
    if enable_tools and active_tools_defs:
        payload["tools"] = [
            {
                "functionDeclarations": active_tools_defs
            }
        ]

    start_time = time.time()
    models_to_try = [GEMINI_MODEL, "gemini-2.0-flash-lite", "gemini-flash-latest"]
    
    async with httpx.AsyncClient() as client:
        # Loop to support sequential tool call routing (up to 5 steps)
        for step in range(5):
            try:
                response = None
                for model in models_to_try:
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
                    try:
                        response = await client.post(url, json=payload, headers=headers, timeout=45.0)
                        if response.status_code == 200:
                            break
                        print(f"[Gemini] Model {model} returned status {response.status_code}: {response.text}")
                    except Exception as e:
                        print(f"[Gemini] Connection error with model {model}: {e}")
                        continue

                if not response or response.status_code != 200:
                    print("[Gemini] All models failed to generate content.")
                    break
                    
                result = response.json()
                
                # Check if model completed the output or wants to call a tool
                candidates = result.get("candidates", [])
                if not candidates:
                    break
                candidate = candidates[0]
                content = candidate.get("content", {})
                parts = content.get("parts", [])
                
                if not parts:
                    break
                    
                # Append this model turn to the contents list for context continuity
                contents.append(content)
                
                func_call_part = next((p for p in parts if "functionCall" in p), None)
                
                # If it's a function call, execute it and post back
                if func_call_part:
                    func_call = func_call_part["functionCall"]
                    tool_name = func_call["name"]
                    tool_args = func_call.get("args", {})
                    
                    print(f"[GeminiClient] Agent requested Tool Execution: {tool_name}({tool_args})")
                    
                    tool_start_time = time.time()
                    tool_error = None
                    tool_result = {}
                    
                    try:
                        tool_result = ToolService.execute_tool(tool_name, tool_args)
                    except Exception as e:
                        tool_error = str(e)
                        tool_result = {"error": tool_error}
                        print(f"[GeminiClient] Tool execution error: {e}")
                        
                    tool_latency_ms = (time.time() - tool_start_time) * 1000
                    
                    # Audit the tool call
                    await log_agent_execution(
                        event_type="tool_execution",
                        name=tool_name,
                        version=ToolService.get_active_version(tool_name),
                        inputs=tool_args,
                        output=tool_result,
                        latency_ms=tool_latency_ms,
                        error=tool_error
                    )
                    
                    # Format function response payload back to Gemini
                    contents.append({
                        "role": "function",
                        "parts": [
                            {
                                "functionResponse": {
                                    "name": tool_name,
                                    "response": tool_result
                                }
                            }
                        ]
                    })
                    
                    # Update contents in payload and continue to next turn
                    payload["contents"] = contents
                    continue
                
                # If it's a regular text response, collect all text parts and return it
                text_content = "".join([p.get("text", "") for p in parts if "text" in p]).strip()
                latency_ms = (time.time() - start_time) * 1000
                
                await log_agent_execution(
                    event_type="prompt_execution",
                    name=prompt_name or "text_generation",
                    version=prompt_version or "N/A",
                    inputs={"prompt_length": len(prompt), "enable_tools": enable_tools},
                    output=text_content,
                    latency_ms=latency_ms
                )
                
                return text_content
                    
            except Exception as e:
                import traceback
                print("[Gemini] Connection or parsing error in agent loop:")
                traceback.print_exc()
                latency_ms = (time.time() - start_time) * 1000
                await log_agent_execution(
                    event_type="prompt_execution",
                    name=prompt_name or "text_generation",
                    version=prompt_version or "N/A",
                    inputs={"prompt_length": len(prompt), "enable_tools": enable_tools},
                    output=None,
                    latency_ms=latency_ms,
                    error=str(e)
                )
                break
                
    return ""
