from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class ProviderRequest:
    messages: List[Dict[str, Any]]
    model: Optional[str] = None
    system_instruction: Optional[str] = None
    temperature: float = 0.4
    max_tokens: int = 2048
    json_mode: bool = False
    json_schema: Optional[Dict[str, Any]] = None
    tools: Optional[List[Dict[str, Any]]] = None
    num_ctx: Optional[int] = None
    timeout_seconds: float = 90.0


@dataclass
class ProviderToolCall:
    name: str
    arguments: Dict[str, Any] = field(default_factory=dict)
    id: Optional[str] = None


@dataclass
class ProviderResponse:
    provider: str
    model: str
    text: str = ""
    parsed_json: Optional[Dict[str, Any]] = None
    tool_calls: List[ProviderToolCall] = field(default_factory=list)
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    latency_ms: float = 0.0
    ttft_ms: Optional[float] = None
    tokens_per_sec: Optional[float] = None
    finish_reason: Optional[str] = None
    offload_mode: Optional[str] = None  # gpu | hybrid | cpu | remote_api


class ProviderError(RuntimeError):
    """Raised when an inference provider fails to fulfill a request."""

    def __init__(self, message: str, status_code: int = 502, retryable: bool = True):
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


class LLMProvider(ABC):
    name: str = "base"

    @abstractmethod
    async def generate(self, req: ProviderRequest) -> ProviderResponse:
        """Execute a chat/text/structured-JSON/tool-calling inference request."""

    @abstractmethod
    async def health(self) -> Dict[str, Any]:
        """Return provider connectivity, model availability, and resource info."""

    @abstractmethod
    async def list_models(self) -> List[Dict[str, Any]]:
        """Return available models on the provider."""
