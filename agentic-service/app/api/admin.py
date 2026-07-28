from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from app.auth import get_current_user, TokenUser
from app.services.prompt_service import PromptService
from app.services.tool_service import ToolService
from app.models.audit import AgentAuditLog

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

class PromptRegisterRequest(BaseModel):
    version: str
    template: str
    system_instruction: Optional[str] = None
    description: str = ""

class RollbackRequest(BaseModel):
    version: str

class ToolRegisterRequest(BaseModel):
    version: str
    description: str
    parameters: Dict[str, Any]

@router.get("/prompts")
async def list_prompts(current_user: TokenUser = Depends(get_current_user)):
    """List all registered prompt templates on the file system."""
    return PromptService.list_prompts()

@router.post("/prompts/{name}")
async def create_prompt_version(
    name: str, 
    payload: PromptRegisterRequest, 
    current_user: TokenUser = Depends(get_current_user)
):
    """Save a new prompt version file to disk."""
    success = PromptService.save_prompt_version(
        prompt_name=name,
        version=payload.version,
        template=payload.template,
        system_instruction=payload.system_instruction,
        description=payload.description
    )
    if not success:
        raise HTTPException(status_code=500, detail="Failed to save prompt version file")
    return {"status": "success", "message": f"Prompt version '{payload.version}' saved for '{name}'"}

@router.put("/prompts/{name}/rollback")
async def rollback_prompt(
    name: str, 
    payload: RollbackRequest, 
    current_user: TokenUser = Depends(get_current_user)
):
    """Change the active version of a prompt in prompts/manifest.json."""
    try:
        success = PromptService.update_active_version(name, payload.version)
        if success:
            return {"status": "success", "message": f"Prompt '{name}' rolled back/updated to version '{payload.version}'"}
        raise HTTPException(status_code=500, detail="Failed to update active version in manifest")
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))

@router.get("/tools")
async def list_tools(current_user: TokenUser = Depends(get_current_user)):
    """List all registered tool schemas on the file system."""
    return ToolService.list_tools()

@router.post("/tools/{name}")
async def create_tool_version(
    name: str, 
    payload: ToolRegisterRequest, 
    current_user: TokenUser = Depends(get_current_user)
):
    """Save a new tool schema version to disk."""
    success = ToolService.save_tool_version(
        tool_name=name,
        version=payload.version,
        description=payload.description,
        parameters=payload.parameters
    )
    if not success:
        raise HTTPException(status_code=500, detail="Failed to save tool version file")
    return {"status": "success", "message": f"Tool version '{payload.version}' saved for '{name}'"}

@router.put("/tools/{name}/rollback")
async def rollback_tool(
    name: str, 
    payload: RollbackRequest, 
    current_user: TokenUser = Depends(get_current_user)
):
    """Change the active version of a tool in tools/manifest.json."""
    try:
        success = ToolService.update_active_version(name, payload.version)
        if success:
            return {"status": "success", "message": f"Tool '{name}' rolled back/updated to version '{payload.version}'"}
        raise HTTPException(status_code=500, detail="Failed to update active version in manifest")
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))

@router.get("/audit-logs", response_model=List[Dict[str, Any]])
async def query_audit_logs(
    limit: int = 50, 
    event_type: Optional[str] = None,
    current_user: TokenUser = Depends(get_current_user)
):
    """Fetch the latest agent audit and execution logs from the database."""
    query = {}
    if event_type:
        query["event_type"] = event_type
        
    logs = await AgentAuditLog.find(query).sort("-created_at").limit(limit).to_list()
    
    output = []
    for log in logs:
        output.append({
            "id": str(log.id),
            "event_type": log.event_type,
            "name": log.name,
            "version": log.version,
            "inputs": log.inputs,
            "output": log.output,
            "latency_ms": log.latency_ms,
            "error": log.error,
            "created_at": log.created_at.isoformat()
        })
    return output
