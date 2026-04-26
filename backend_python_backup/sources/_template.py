"""
Template for adding a new content source.

Steps:
1. Copy this file to sources/my_source.py
2. Set source_type to a unique string (used in sources.yaml)
3. Implement fetch() — return a list of FetchedContent objects
4. Implement validate_config() — return True if the config is valid
5. Add an entry to config/sources.yaml with source_type matching your class

That's it. The registry auto-discovers this file on startup.
"""
from typing import Any

from sources.base import BaseSource, FetchedContent


class MyCustomSource(BaseSource):
    source_type = "my_custom"  # must be unique; matches sources.yaml source_type

    async def fetch(self) -> list[FetchedContent]:
        """
        Fetch content from your source.

        self.source_id  — the slug from sources.yaml (e.g. "my_blog")
        self.config     — the per-source config dict from sources.yaml

        Return a list of FetchedContent. Use a stable external_id per item
        so deduplication works correctly across runs.
        """
        # Example:
        # items = await my_api_client.get_posts(self.config["api_key"])
        # return [
        #     FetchedContent(
        #         external_id=f"{self.source_id}:{item['id']}",
        #         title=item["title"],
        #         body=item["body"],
        #         url=item.get("url"),
        #         published_at=item.get("created_at"),
        #         engagement_signals={"likes": item.get("likes", 0)},
        #     )
        #     for item in items
        # ]
        raise NotImplementedError

    async def validate_config(self) -> bool:
        """Return True if config keys are present and the source is reachable."""
        required_keys = ["api_key"]  # replace with your required config keys
        return all(k in self.config for k in required_keys)
