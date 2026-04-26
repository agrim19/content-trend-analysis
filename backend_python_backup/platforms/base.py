from abc import ABC, abstractmethod
from typing import Any

from pydantic import BaseModel


class ApprovedPost(BaseModel):
    post_id: int
    draft_id: int
    platform_id: str
    content: str
    approved_by: str
    metadata: dict[str, Any] = {}


class PublishResult(BaseModel):
    success: bool
    platform_post_id: str | None = None
    platform_url: str | None = None
    status: str
    error_message: str | None = None
    raw_response: dict[str, Any] = {}


class PostStatus(BaseModel):
    platform_post_id: str
    status: str
    metrics: dict[str, Any] = {}


class BasePlatform(ABC):
    platform_id: str

    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config

    @abstractmethod
    async def publish(self, post: ApprovedPost) -> PublishResult:
        """Publish an approved post to the platform."""

    @abstractmethod
    async def get_status(self, platform_post_id: str) -> PostStatus:
        """Retrieve current status and metrics for a published post."""

    @abstractmethod
    async def validate_credentials(self) -> bool:
        """Check that credentials are valid and the platform is reachable."""
