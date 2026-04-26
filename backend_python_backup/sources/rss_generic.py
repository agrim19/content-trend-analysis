import hashlib
import logging
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx
import xml.etree.ElementTree as ET

from sources.base import BaseSource, FetchedContent

logger = logging.getLogger(__name__)


class RssGenericSource(BaseSource):
    source_type = "rss_generic"

    async def fetch(self) -> list[FetchedContent]:
        url: str = self.config["url"]
        max_items: int = self.config.get("max_items", 20)

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            response = await client.get(url, headers={"User-Agent": "Mozilla/5.0 ContentBot/1.0"})
            response.raise_for_status()

        root = ET.fromstring(response.text)
        ns = {"atom": "http://www.w3.org/2005/Atom"}

        items: list[FetchedContent] = []

        channel = root.find("channel")
        if channel is not None:
            raw_items = channel.findall("item")[:max_items]
            for item in raw_items:
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                description = (item.findtext("description") or "").strip()
                guid = item.findtext("guid") or link or hashlib.md5(title.encode()).hexdigest()
                pub_date_str = item.findtext("pubDate")

                published_at: datetime | None = None
                if pub_date_str:
                    try:
                        published_at = parsedate_to_datetime(pub_date_str).astimezone(timezone.utc)
                    except Exception:
                        pass

                external_id = hashlib.sha256(f"{self.source_id}:{guid}".encode()).hexdigest()[:64]

                items.append(FetchedContent(
                    external_id=external_id,
                    title=title,
                    body=description,
                    url=link or None,
                    published_at=published_at,
                    engagement_signals={},
                ))
        else:
            entries = root.findall("atom:entry", ns)[:max_items]
            for entry in entries:
                title = (entry.findtext("atom:title", namespaces=ns) or "").strip()
                link_el = entry.find("atom:link", ns)
                link = link_el.get("href", "") if link_el is not None else ""
                summary = (entry.findtext("atom:summary", namespaces=ns) or "").strip()
                entry_id = entry.findtext("atom:id", namespaces=ns) or link
                updated_str = entry.findtext("atom:updated", namespaces=ns)

                published_at = None
                if updated_str:
                    try:
                        published_at = datetime.fromisoformat(updated_str.replace("Z", "+00:00"))
                    except Exception:
                        pass

                external_id = hashlib.sha256(f"{self.source_id}:{entry_id}".encode()).hexdigest()[:64]

                items.append(FetchedContent(
                    external_id=external_id,
                    title=title,
                    body=summary,
                    url=link or None,
                    published_at=published_at,
                    engagement_signals={},
                ))

        logger.info("RSS %s: fetched %d items", self.source_id, len(items))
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
