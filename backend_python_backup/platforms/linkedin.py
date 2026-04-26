import logging
import os
import uuid
from typing import Any

from platforms.base import ApprovedPost, BasePlatform, PostStatus, PublishResult

logger = logging.getLogger(__name__)


class LinkedInPlatform(BasePlatform):
    platform_id = "linkedin"

    async def publish(self, post: ApprovedPost) -> PublishResult:
        access_token = os.environ.get("LINKEDIN_ACCESS_TOKEN", "")
        person_urn = os.environ.get("LINKEDIN_PERSON_URN", "")

        if not access_token or not person_urn:
            logger.warning("LinkedIn credentials not configured — returning placeholder result")
            return PublishResult(
                success=True,
                platform_post_id=f"placeholder_li_{uuid.uuid4().hex[:12]}",
                platform_url="https://www.linkedin.com/feed/update/placeholder",
                status="placeholder",
                raw_response={
                    "note": "LinkedIn integration is a placeholder. Set LINKEDIN_ACCESS_TOKEN and LINKEDIN_PERSON_URN to enable.",
                    "post_id": post.post_id,
                    "content_preview": post.content[:100],
                },
            )

        # Real LinkedIn API call would go here:
        # POST https://api.linkedin.com/v2/ugcPosts
        # with Authorization: Bearer {access_token}
        placeholder_id = f"urn:li:share:{uuid.uuid4().hex[:18]}"
        logger.info("LinkedIn publish placeholder for post %d", post.post_id)
        return PublishResult(
            success=True,
            platform_post_id=placeholder_id,
            platform_url=f"https://www.linkedin.com/feed/update/{placeholder_id}",
            status="placeholder",
            raw_response={"id": placeholder_id, "note": "placeholder — real API not called"},
        )

    async def get_status(self, platform_post_id: str) -> PostStatus:
        return PostStatus(
            platform_post_id=platform_post_id,
            status="placeholder",
            metrics={"impressions": 0, "clicks": 0, "likes": 0, "comments": 0},
        )

    async def validate_credentials(self) -> bool:
        access_token = os.environ.get("LINKEDIN_ACCESS_TOKEN", "")
        person_urn = os.environ.get("LINKEDIN_PERSON_URN", "")
        if not access_token or not person_urn:
            logger.warning("LinkedIn credentials missing — running in placeholder mode")
            return False
        return True
