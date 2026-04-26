import json
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from analysis.prompt_manager import prompt_manager
from analysis.schemas import AnalysisOutput
from config_manager import config
from db.models import AnalysisRun, RawContent, TrendCluster
from llm_client import call_llm

logger = logging.getLogger(__name__)


async def run_analysis_pipeline(db: AsyncSession) -> AnalysisRun | None:
    app_cfg = config.get("app", "analysis") or {}
    lookback_days: int = app_cfg.get("lookback_days", 7)
    min_content: int = app_cfg.get("min_content_for_analysis", 5)
    max_clusters: int = app_cfg.get("max_clusters_per_run", 10)
    score_threshold: float = app_cfg.get("score_threshold", 0.5)

    since = datetime.now(timezone.utc) - timedelta(days=lookback_days)

    result = await db.execute(
        select(RawContent).where(
            RawContent.ingested_at >= since,
            RawContent.is_analysed == False,  # noqa: E712
        ).order_by(RawContent.ingested_at.desc())
    )
    contents = result.scalars().all()

    if len(contents) < min_content:
        logger.info(
            "Skipping analysis — only %d unanalysed items (need %d)",
            len(contents), min_content,
        )
        return None

    logger.info("Running analysis on %d content items", len(contents))

    date_range = f"{since.date().isoformat()} to {datetime.now(timezone.utc).date().isoformat()}"
    content_json = json.dumps([
        {
            "id": str(c.id),
            "title": c.title,
            "body": c.body[:500],
            "url": c.url,
            "published_at": c.published_at.isoformat() if c.published_at else None,
            "engagement_signals": c.engagement_signals,
        }
        for c in contents
    ], indent=2)

    prompt_version, rendered_prompt = prompt_manager.render(
        "analysis",
        content_count=len(contents),
        date_range=date_range,
        content_json=content_json,
    )

    raw_output = await call_llm(rendered_prompt)

    try:
        raw_json = _extract_json(raw_output)
        output_data = AnalysisOutput.model_validate_json(raw_json)
    except Exception as exc:
        logger.error("Failed to parse LLM analysis output: %s\nRaw: %s", exc, raw_output[:500])
        raise

    analysis_run = AnalysisRun(
        prompt_version=prompt_version,
        input_count=len(contents),
        output=output_data.model_dump(),
    )
    db.add(analysis_run)
    await db.flush()

    for cluster_data in output_data.trend_clusters[:max_clusters]:
        cluster = TrendCluster(
            analysis_run_id=analysis_run.id,
            topic=cluster_data.topic,
            pattern_description=cluster_data.pattern_description,
            tone=cluster_data.tone,
            recommended_angles=cluster_data.recommended_angles,
            score=cluster_data.score,
            content_ids=cluster_data.supporting_content_ids,
        )
        db.add(cluster)

    content_ids = [c.id for c in contents]
    await db.execute(
        update(RawContent)
        .where(RawContent.id.in_(content_ids))
        .values(is_analysed=True)
    )

    await db.commit()
    logger.info(
        "Analysis run %d complete — %d clusters found",
        analysis_run.id,
        len(output_data.trend_clusters),
    )
    return analysis_run


def _extract_json(text: str) -> str:
    """Extract JSON from LLM output, stripping markdown fences if present."""
    text = text.strip()
    if text.startswith("```"):
        lines = text.split("\n")
        text = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1:
        return text[start:end + 1]
    return text
