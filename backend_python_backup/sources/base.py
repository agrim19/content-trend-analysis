from abc import ABC, abstractmethod
from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class FetchedContent(BaseModel):
    external_id: str
    title: str
    body: str
    url: str | None = None
    published_at: datetime | None = None
    engagement_signals: dict[str, Any] = Field(default_factory=dict)


class BaseSource(ABC):
    source_type: str

    def __init__(self, source_id: str, config: dict[str, Any]) -> None:
        self.source_id = source_id
        self.config = config

    @abstractmethod
    async def fetch(self) -> list[FetchedContent]:
        """Fetch new content items. Must be idempotent — IDs are used for deduplication."""

    @abstractmethod
    async def validate_config(self) -> bool:
        """Validate that the config is correct and reachable. Returns True if valid."""
