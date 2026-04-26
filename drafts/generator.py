import json
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from tenacity import retry, stop_after_attempt, wait_exponential

from analysis.pipeline import _extract_json
from analysis.prompt_manager import prompt_manager
from llm_client import call_llm
from config_manager import config
from db.models import Draft, PostStatus, RawContent, TrendCluster
from drafts.schemas import GeneratedDraft

logger = logging.getLogger(__name__)


async def generate_drafts_for_cluster(
    db: AsyncSession,
    cluster_id: int,
) -> list[Draft]:
    result = await db.execute(select(TrendCluster).where(TrendCluster.id == cluster_id))
    cluster = result.scalar_one_or_none()
    if cluster is None:
        raise ValueError(f"TrendCluster {cluster_id} not found")

    platforms_cfg = config.platforms()
    active_platforms = [p for p in platforms_cfg if p.get("is_active", True)]

    content_pieces: list[dict] = []
    if cluster.content_ids:
        try:
            raw_ids = [int(cid) for cid in cluster.content_ids if cid.isdigit()]
            if raw_ids:
                rows = await db.execute(
                    select(RawContent).where(RawContent.id.in_(raw_ids))
                )
                for rc in rows.scalars().all():
                    content_pieces.append({
                        "title": rc.title,
                        "body": rc.body[:400],
                        "url": rc.url,
                    })
        except Exception as exc:
            logger.warning("Could not load supporting content for cluster %d: %s", cluster_id, exc)

    supporting_content = json.dumps(content_pieces, indent=2) if content_pieces else "(no supporting content)"

    created_drafts: list[Draft] = []

    for platform in active_platforms:
        platform_id = platform["platform_id"]
        try:
            draft = await _generate_single_draft(
                db=db,
                cluster=cluster,
                platform_id=platform_id,
                supporting_content=supporting_content,
            )
            created_drafts.append(draft)
        except Exception as exc:
            logger.error(
                "Failed to generate draft for cluster %d / platform %s: %s",
                cluster_id, platform_id, exc,
            )

    return created_drafts


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=30),
    reraise=True,
)
async def _generate_single_draft(
    db: AsyncSession,
    cluster: TrendCluster,
    platform_id: str,
    supporting_content: str,
) -> Draft:
    angles_str = ", ".join(cluster.recommended_angles) if cluster.recommended_angles else "general interest"

    prompt_version, rendered_prompt = prompt_manager.render(
        "draft_generation",
        topic=cluster.topic,
        pattern_description=cluster.pattern_description,
        tone=cluster.tone or "professional",
        recommended_angles=angles_str,
        supporting_content=supporting_content,
        platform=platform_id,
    )

    raw_content = await call_llm(rendered_prompt)
    post_content = _extract_json(raw_content) if raw_content.strip().startswith("{") else raw_content.strip()

    draft = Draft(
        trend_cluster_id=cluster.id,
        content=post_content,
        platform_id=platform_id,
        status=PostStatus.pending_approval,
    )
    db.add(draft)
    await db.flush()
    logger.info(
        "Generated draft %d for cluster %d / platform %s",
        draft.id, cluster.id, platform_id,
    )
    return draft
