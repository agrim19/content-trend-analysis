import hashlib
import logging
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from sources.base import BaseSource, FetchedContent

logger = logging.getLogger(__name__)


class ScraperGenericSource(BaseSource):
    source_type = "scraper_generic"

    async def fetch(self) -> list[FetchedContent]:
        url: str = self.config["url"]
        content_selector: str = self.config.get("content_selector", "article")
        title_selector: str = self.config.get("title_selector", "h1, h2")
        body_selector: str = self.config.get("body_selector", "p")
        max_items: int = self.config.get("max_items", 10)

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            response = await client.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 ContentBot/1.0"},
            )
            response.raise_for_status()

        soup = BeautifulSoup(response.text, "html.parser")
        containers = soup.select(content_selector)[:max_items]

        base = f"{urlparse(url).scheme}://{urlparse(url).netloc}"
        items: list[FetchedContent] = []

        for container in containers:
            title_el = container.select_one(title_selector)
            title = title_el.get_text(strip=True) if title_el else ""

            body_parts = [el.get_text(strip=True) for el in container.select(body_selector)]
            body = " ".join(p for p in body_parts if p)

            if not title and not body:
                continue

            link_el = container.find("a", href=True)
            item_url: str | None = None
            if link_el:
                item_url = urljoin(base, link_el["href"])

            raw_id = f"{self.source_id}:{item_url or title}"
            external_id = hashlib.sha256(raw_id.encode()).hexdigest()[:64]

            items.append(FetchedContent(
                external_id=external_id,
                title=title or "(untitled)",
                body=body or title,
                url=item_url,
                published_at=None,
                engagement_signals={},
            ))

        logger.info("Scraper %s: fetched %d items", self.source_id, len(items))
        return items

    async def validate_config(self) -> bool:
        url = self.config.get("url")
        if not url:
            return False
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                r = await client.head(url)
                return r.status_code < 500
        except Exception:
            return False
