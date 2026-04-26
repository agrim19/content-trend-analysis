"""
Template for adding a new publishing platform.

Steps:
1. Copy this file to platforms/my_platform.py
2. Set platform_id to a unique string (used in platforms.yaml and drafts)
3. Implement publish() — make the API call, return PublishResult
4. Implement get_status() — return current post metrics/status
5. Implement validate_credentials() — return True if auth works
6. Add an entry to config/platforms.yaml with the matching platform_id

The registry auto-discovers this file on startup. No other changes needed.
"""
import os
from typing import Any

from platforms.base import ApprovedPost, BasePlatform, PostStatus, PublishResult


class MyPlatform(BasePlatform):
    platform_id = "my_platform"  # must be unique; matches platforms.yaml platform_id

    async def publish(self, post: ApprovedPost) -> PublishResult:
        """
        Publish post.content to the platform.

        post.post_id        — internal DB id
        post.content        — the full text to publish
        post.approved_by    — who approved it
        post.metadata       — any extra context

        Return a PublishResult. On failure, set success=False and include error_message.
        """
        api_key = os.environ.get("MY_PLATFORM_API_KEY", "")
        # ... make API call ...
        return PublishResult(
            success=True,
            platform_post_id="remote_id_123",
            platform_url="https://myplatform.com/posts/123",
            status="published",
        )

    async def get_status(self, platform_post_id: str) -> PostStatus:
        """Fetch engagement metrics for a published post."""
        return PostStatus(
            platform_post_id=platform_post_id,
            status="published",
            metrics={"views": 0, "likes": 0},
        )

    async def validate_credentials(self) -> bool:
        """Return True if the platform API is reachable with current credentials."""
        return bool(os.environ.get("MY_PLATFORM_API_KEY"))
