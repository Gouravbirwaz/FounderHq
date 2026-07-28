import os
import json
from pathlib import Path
from typing import Dict, Any, Tuple, Optional

PROMPTS_DIR = Path(__file__).resolve().parent.parent / "prompts"
MANIFEST_PATH = PROMPTS_DIR / "manifest.json"

class PromptService:
    @staticmethod
    def get_manifest() -> Dict[str, str]:
        """Read the manifest file containing active prompt versions."""
        if not MANIFEST_PATH.exists():
            # If the manifest doesn't exist, try to recreate a default one
            default_manifest = {
                "news_advisory": "1.0.0",
                "lead_intelligence": "1.0.0",
                "griller_opening_question": "1.0.0",
                "griller_judge_response": "1.0.0",
                "griller_next_question": "1.0.0",
                "griller_judge_verdict": "1.0.0",
                "griller_final_report": "1.0.0"
            }
            PROMPTS_DIR.mkdir(parents=True, exist_ok=True)
            with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
                json.dump(default_manifest, f, indent=2)
            return default_manifest
        
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[PromptService] Error reading manifest.json: {e}")
            return {}

    @staticmethod
    def get_active_version(prompt_name: str) -> str:
        """Get the active version of a prompt from the manifest."""
        manifest = PromptService.get_manifest()
        return manifest.get(prompt_name, "1.0.0")

    @staticmethod
    def get_prompt(prompt_name: str, version: str = "active") -> Dict[str, Any]:
        """
        Fetch the prompt JSON structure from disk.
        If version is "active", resolve it using the manifest.
        """
        if version == "active":
            resolved_version = PromptService.get_active_version(prompt_name)
        else:
            resolved_version = version

        prompt_file = PROMPTS_DIR / prompt_name / f"{resolved_version}.json"
        
        if not prompt_file.exists():
            raise FileNotFoundError(
                f"Prompt '{prompt_name}' version '{resolved_version}' not found at {prompt_file}"
            )
            
        try:
            with open(prompt_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            raise RuntimeError(f"Failed to read prompt version file {prompt_file}: {str(e)}")

    @staticmethod
    def render_prompt(prompt_name: str, version: str = "active", **kwargs) -> Tuple[str, Optional[str]]:
        """
        Retrieves the prompt template and system instruction, then formats them with kwargs.
        Returns a tuple: (formatted_template, formatted_system_instruction).
        """
        prompt_data = PromptService.get_prompt(prompt_name, version)
        
        template = prompt_data.get("template", "")
        system_instruction = prompt_data.get("system_instruction")

        # Format template
        try:
            formatted_template = template.format(**kwargs)
        except KeyError as e:
            print(f"[PromptService] Warning: Missing key {e} for formatting prompt '{prompt_name}'")
            # Fallback: format using a safe approach that keeps unformatted keys
            formatted_template = template
            for k, v in kwargs.items():
                formatted_template = formatted_template.replace(f"{{{k}}}", str(v))
        except Exception as e:
            print(f"[PromptService] Error formatting template: {e}")
            formatted_template = template

        # Format system instruction if present
        formatted_sys_instr = None
        if system_instruction:
            try:
                formatted_sys_instr = system_instruction.format(**kwargs)
            except KeyError as e:
                print(f"[PromptService] Warning: Missing key {e} for system instruction '{prompt_name}'")
                formatted_sys_instr = system_instruction
                for k, v in kwargs.items():
                    formatted_sys_instr = formatted_sys_instr.replace(f"{{{k}}}", str(v))
            except Exception as e:
                print(f"[PromptService] Error formatting system instruction: {e}")
                formatted_sys_instr = system_instruction

        return formatted_template, formatted_sys_instr

    @staticmethod
    def update_active_version(prompt_name: str, version: str) -> bool:
        """
        Updates the manifest file to change the active version of a prompt (rollback/upgrade).
        """
        # First verify the version file exists
        prompt_file = PROMPTS_DIR / prompt_name / f"{version}.json"
        if not prompt_file.exists():
            raise FileNotFoundError(f"Cannot activate version '{version}' for prompt '{prompt_name}': File not found.")

        manifest = PromptService.get_manifest()
        manifest[prompt_name] = version

        try:
            with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
                json.dump(manifest, f, indent=2)
            print(f"[PromptService] Activated version '{version}' for prompt '{prompt_name}'")
            return True
        except Exception as e:
            print(f"[PromptService] Failed to update manifest: {e}")
            return False

    @staticmethod
    def save_prompt_version(
        prompt_name: str, 
        version: str, 
        template: str, 
        system_instruction: Optional[str] = None, 
        description: str = ""
    ) -> bool:
        """
        Saves a new prompt version to disk.
        """
        prompt_dir = PROMPTS_DIR / prompt_name
        prompt_dir.mkdir(parents=True, exist_ok=True)
        
        prompt_file = prompt_dir / f"{version}.json"
        
        payload = {
            "template": template,
            "system_instruction": system_instruction,
            "description": description
        }
        
        try:
            with open(prompt_file, "w", encoding="utf-8") as f:
                json.dump(payload, f, indent=2)
            print(f"[PromptService] Successfully saved prompt '{prompt_name}' version '{version}'")
            return True
        except Exception as e:
            print(f"[PromptService] Failed to save prompt version file: {e}")
            return False

    @staticmethod
    def list_prompts() -> Dict[str, Dict[str, Any]]:
        """
        Lists all prompt directories, their available versions, and their active version.
        """
        manifest = PromptService.get_manifest()
        result = {}
        
        if not PROMPTS_DIR.exists():
            return result
            
        for child in PROMPTS_DIR.iterdir():
            if child.is_dir():
                prompt_name = child.name
                versions = []
                for file in child.glob("*.json"):
                    versions.append(file.stem)
                result[prompt_name] = {
                    "active_version": manifest.get(prompt_name, "N/A"),
                    "available_versions": sorted(versions)
                }
        return result
