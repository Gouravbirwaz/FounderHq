import os
import json
from pathlib import Path
from typing import Dict, Any, List, Optional
from app.workers.sentiment import analyze_text
from app.workers.diligence import generate_ai_diligence_report

TOOLS_DIR = Path(__file__).resolve().parent.parent / "tools"
MANIFEST_PATH = TOOLS_DIR / "manifest.json"

# Direct mapping from tool identifiers to executing python callables
TOOL_CALLABLES = {
    "sentiment_analysis_tool": lambda args: analyze_tool_wrapper(args),
    "diligence_report_tool": lambda args: diligence_tool_wrapper(args)
}

def analyze_tool_wrapper(args: Dict[str, Any]) -> Dict[str, Any]:
    text = args.get("text", "")
    score, label = analyze_text(text)
    return {"score": score, "label": label}

def diligence_tool_wrapper(args: Dict[str, Any]) -> Dict[str, Any]:
    app_details = args.get("app_details", {})
    return generate_ai_diligence_report(app_details)

class ToolService:
    @staticmethod
    def get_manifest() -> Dict[str, str]:
        """Read the tools manifest containing active versions."""
        if not MANIFEST_PATH.exists():
            default_manifest = {
                "sentiment_analysis_tool": "1.0.0",
                "diligence_report_tool": "1.0.0"
            }
            TOOLS_DIR.mkdir(parents=True, exist_ok=True)
            with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
                json.dump(default_manifest, f, indent=2)
            return default_manifest
        
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[ToolService] Error reading manifest.json: {e}")
            return {}

    @staticmethod
    def get_active_version(tool_name: str) -> str:
        """Get active version of a tool."""
        manifest = ToolService.get_manifest()
        return manifest.get(tool_name, "1.0.0")

    @staticmethod
    def get_tool_definition(tool_name: str, version: str = "active") -> Dict[str, Any]:
        """
        Fetch a tool's JSON definition from disk.
        """
        if version == "active":
            resolved_version = ToolService.get_active_version(tool_name)
        else:
            resolved_version = version
            
        tool_file = TOOLS_DIR / tool_name / f"{resolved_version}.json"
        
        if not tool_file.exists():
            raise FileNotFoundError(
                f"Tool definition '{tool_name}' version '{resolved_version}' not found at {tool_file}"
            )
            
        try:
            with open(tool_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            raise RuntimeError(f"Failed to read tool definition file {tool_file}: {str(e)}")

    @staticmethod
    def get_active_tools() -> List[Dict[str, Any]]:
        """
        Get the list of all active tool definitions in Gemini Function Declaration format.
        """
        manifest = ToolService.get_manifest()
        active_tools = []
        
        for tool_name in manifest.keys():
            try:
                definition = ToolService.get_tool_definition(tool_name, "active")
                # Wrap it in standard Gemini tool schema if needed,
                # or just return the definition. We will structure the payload in gemini_client.py
                active_tools.append(definition)
            except Exception as e:
                print(f"[ToolService] Warning: Failed to load active tool '{tool_name}': {e}")
                
        return active_tools

    @staticmethod
    def update_active_version(tool_name: str, version: str) -> bool:
        """
        Changes the active tool version in the manifest.
        """
        # First verify the version file exists
        tool_file = TOOLS_DIR / tool_name / f"{version}.json"
        if not tool_file.exists():
            raise FileNotFoundError(f"Cannot activate version '{version}' for tool '{tool_name}': File not found.")

        manifest = ToolService.get_manifest()
        manifest[tool_name] = version

        try:
            with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
                json.dump(manifest, f, indent=2)
            print(f"[ToolService] Activated version '{version}' for tool '{tool_name}'")
            return True
        except Exception as e:
            print(f"[ToolService] Failed to update manifest: {e}")
            return False

    @staticmethod
    def save_tool_version(tool_name: str, version: str, description: str, parameters: Dict[str, Any]) -> bool:
        """
        Saves a new tool definition version to disk.
        """
        tool_dir = TOOLS_DIR / tool_name
        tool_dir.mkdir(parents=True, exist_ok=True)
        
        tool_file = tool_dir / f"{version}.json"
        
        payload = {
            "name": tool_name,
            "description": description,
            "parameters": parameters
        }
        
        try:
            with open(tool_file, "w", encoding="utf-8") as f:
                json.dump(payload, f, indent=2)
            print(f"[ToolService] Successfully saved tool '{tool_name}' version '{version}'")
            return True
        except Exception as e:
            print(f"[ToolService] Failed to save tool version file: {e}")
            return False

    @staticmethod
    def list_tools() -> Dict[str, Dict[str, Any]]:
        """
        Lists all tool directories, their available versions, and their active version.
        """
        manifest = ToolService.get_manifest()
        result = {}
        
        if not TOOLS_DIR.exists():
            return result
            
        for child in TOOLS_DIR.iterdir():
            if child.is_dir():
                tool_name = child.name
                versions = []
                for file in child.glob("*.json"):
                    versions.append(file.stem)
                result[tool_name] = {
                    "active_version": manifest.get(tool_name, "N/A"),
                    "available_versions": sorted(versions)
                }
        return result

    @staticmethod
    def execute_tool(tool_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """
        Executes a registered tool call with the provided arguments.
        """
        if tool_name not in TOOL_CALLABLES:
            raise KeyError(f"Tool '{tool_name}' is not registered with an execution handler.")
            
        try:
            executor = TOOL_CALLABLES[tool_name]
            result = executor(arguments)
            return result
        except Exception as e:
            raise RuntimeError(f"Tool execution failed for '{tool_name}': {str(e)}")
