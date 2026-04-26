import logging
import os
import uuid
from typing import Any

from platforms.base import ApprovedPost, BasePlatform, PostStatus, PublishResult

logger = logging.getLogger(__name__)


class TwitterPlatform(BasePlatform):
    platform_id = "twitter"

    async def publish(self, post: ApprovedPost) -> PublishResult:
        bearer_token = os.environ.get("TWITTER_BEARER_TOKEN", "")
        api_key = os.environ.get("TWITTER_API_KEY", "")

        if not bearer_token or not api_key:
            logger.warning("Twitter credentials not configured — returning placeholder result")
            placeholder_id = str(uuid.uuid4().int)[:19]
            return PublishResult(
                success=True,
                platform_post_id=placeholder_id,
                platform_url=f"https://twitter.com/i/web/status/{placeholder_id}",
                status="placeholder",
                raw_response={
                    "note": "Twitter integration is a placeholder. Set TWITTER_BEARER_TOKEN and TWITTER_API_KEY to enable.",
                    "post_id": post.post_id,
                    "content_preview": post.content[:50],
                },
            )

        # Real Twitter API v2 call would go here:
        # POST https://api.twitter.com/2/tweets
        # with Authorization: Bearer {bearer_token}
        placeholder_id = str(uuid.uuid4().int)[:19]
        logger.info("Twitter publish placeholder for post %d", post.post_id)
        return PublishResult(
            success=True,
            platform_post_id=placeholder_id,
            platform_url=f"https://twitter.com/i/web/status/{placeholder_id}",
            status="placeholder",
            raw_response={"data": {"id": placeholder_id}, "note": "placeholder — real API not called"},
        )

    async def get_status(self, platform_post_id: str) -> PostStatus:
        return PostStatus(
            platform_post_id=platform_post_id,
            status="placeholder",
            metrics={"retweets": 0, "likes": 0, "replies": 0, "impressions": 0},
        )

    async def validate_credentials(self) -> bool:
        bearer_token = os.environ.get("TWITTER_BEARER_TOKEN", "")
        api_key = os.environ.get("TWITTER_API_KEY", "")
        if not bearer_token or not api_key:
            logger.warning("Twitter credentials missing — running in placeholder mode")
            return False
        return True
