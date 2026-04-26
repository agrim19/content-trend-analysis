import asyncio
import json
import logging
import os
from datetime import datetime, timezone
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from analysis.pipeline import run_analysis_pipeline
from config_manager import config
from db.database import AsyncSessionLocal
from db.models import Draft, Post, PostStatus, RawContent, Source, TrendCluster
from drafts.generator import generate_drafts_for_cluster
from platforms.base import ApprovedPost
from platforms.registry import build_platform
from queue.jobs import AnalysisJob, GenerationJob, IngestJob, PublishJob
from sources.registry import build_source

logger = logging.getLogger(__name__)

QUEUE_NAMES = {
    "ingest": "bull:ingest:",
    "analysis": "bull:analysis:",
    "generation": "bull:generation:",
    "publish": "bull:publish:",
    "dead_letter": "bull:dead_letter:",
}


class BullMQWorker:
    def __init__(self, redis_url: str) -> None:
        self.redis_url = redis_url
        self.redis: Redis | None = None
        self._running = False

    async def connect(self) -> None:
        self.redis = Redis.from_url(self.redis_url, decode_responses=True)
        await self.redis.ping()
        logger.info("Worker connected to Redis")

    async def disconnect(self) -> None:
        if self.redis:
            await self.redis.aclose()

    async def enqueue(self, queue: str, payload: dict[str, Any]) -> str:
        """Add a job to a BullMQ-compatible queue."""
        if self.redis is None:
            raise RuntimeError("Worker not connected")
        import uuid
        job_id = str(uuid.uuid4())
        job_data = {
            "id": job_id,
            "name": queue,
            "data": json.dumps(payload),
            "opts": json.dumps({"attempts": 3, "backoff": {"type": "exponential", "delay": 1000}}),
            "timestamp": int(datetime.now(timezone.utc).timestamp() * 1000),
            "attemptsMade": 0,
            "stacktrace": "[]",
            "returnvalue": "null",
            "processedOn": 0,
            "finishedOn": 0,
        }
        key = f"bull:{queue}:{job_id}"
        await self.redis.hset(key, mapping=job_data)
        await self.redis.lpush(f"bull:{queue}:wait", job_id)
        logger.debug("Enqueued job %s to queue %s", job_id, queue)
        return job_id

    async def start(self) -> None:
        self._running = True
        logger.info("BullMQ worker started")
        await asyncio.gather(
            self._poll_queue("ingest", self._handle_ingest),
            self._poll_queue("analysis", self._handle_analysis),
            self._poll_queue("generation", self._handle_generation),
            self._poll_queue("publish", self._handle_publish),
        )

    def stop(self) -> None:
        self._running = False

    async def _poll_queue(self, queue_name: str, handler) -> None:
        wait_key = f"bull:{queue_name}:wait"
        active_key = f"bull:{queue_name}:active"
        completed_key = f"bull:{queue_name}:completed"
        failed_key = f"bull:{queue_name}:failed"

        while self._running:
            try:
                job_id = await self.redis.brpoplpush(wait_key, active_key, timeout=2)
                if not job_id:
                    continue

                job_key = f"bull:{queue_name}:{job_id}"
                job_data_raw = await self.redis.hget(job_key, "data")
                if not job_data_raw:
                    continue

                job_data = json.loads(job_data_raw)
                attempts_made = int(await self.redis.hget(job_key, "attemptsMade") or 0)
                max_attempts = 3

                logger.info("Processing job %s from queue %s", job_id, queue_name)

                try:
                    await handler(job_data)
                    await self.redis.hset(job_key, "finishedOn", int(datetime.now(timezone.utc).timestamp() * 1000))
                    await self.redis.lrem(active_key, 1, job_id)
                    await self.redis.lpush(completed_key, job_id)
                    logger.info("Job %s completed", job_id)

                except Exception as exc:
                    attempts_made += 1
                    await self.redis.hset(job_key, "attemptsMade", attempts_made)
                    logger.error("Job %s failed (attempt %d/%d): %s", job_id, attempts_made, max_attempts, exc)

                    if attempts_made >= max_attempts:
                        await self.redis.hset(job_key, "failedReason", str(exc))
                        await self.redis.lrem(active_key, 1, job_id)
                        await self.redis.lpush(failed_key, job_id)
                        await self.redis.lpush("bull:dead_letter:wait", job_id)
                        logger.error("Job %s sent to dead letter queue after %d attempts", job_id, max_attempts)
                    else:
                        delay = 1000 * (2 ** (attempts_made - 1))
                        await asyncio.sleep(delay / 1000)
                        await self.redis.lrem(active_key, 1, job_id)
                        await self.redis.lpush(wait_key, job_id)

            except Exception as exc:
                logger.error("Queue poll error on %s: %s", queue_name, exc)
                await asyncio.sleep(1)

    async def _handle_ingest(self, data: dict[str, Any]) -> None:
        job = IngestJob(**data)
        source = build_source(job.source_type, job.source_id, job.config)
        items = await source.fetch()

        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Source).where(Source.source_id == job.source_id))
            db_source = result.scalar_one_or_none()
            if db_source is None:
                logger.warning("Source %s not in DB, skipping persist", job.source_id)
                return

            dedup_window = config.get("app", "ingestion", "dedup_window_days") or 30
            new_count = 0

            for item in items:
                existing = await db.execute(
                    select(RawContent).where(RawContent.external_id == item.external_id)
                )
                if existing.scalar_one_or_none() is not None:
                    continue

                embedding = await _generate_embedding(item.title + " " + item.body[:500])

                raw = RawContent(
                    source_id=db_source.id,
                    external_id=item.external_id,
                    title=item.title,
                    body=item.body,
                    url=item.url,
                    published_at=item.published_at,
                    engagement_signals=item.engagement_signals,
                    embedding=embedding,
                )
                db.add(raw)
                new_count += 1

            db_source.last_polled_at = datetime.now(timezone.utc)
            await db.commit()
            logger.info("Ingested %d new items from source %s", new_count, job.source_id)

            batch_threshold = config.get("app", "ingestion", "batch_size_threshold") or 10
            if new_count >= batch_threshold:
                await self.enqueue("analysis", {"triggered_by": f"ingest:{job.source_id}"})

    async def _handle_analysis(self, data: dict[str, Any]) -> None:
        job = AnalysisJob(**data)
        async with AsyncSessionLocal() as db:
            analysis_run = await run_analysis_pipeline(db)
            if analysis_run is None:
                return

            score_threshold = config.get("app", "analysis", "score_threshold") or 0.5
            clusters = await db.execute(
                select(TrendCluster).where(
                    TrendCluster.analysis_run_id == analysis_run.id,
                    TrendCluster.score >= score_threshold,
                )
            )
            for cluster in clusters.scalars().all():
                await self.enqueue("generation", {
                    "cluster_id": cluster.id,
                    "analysis_run_id": analysis_run.id,
                })

    async def _handle_generation(self, data: dict[str, Any]) -> None:
        job = GenerationJob(**data)
        async with AsyncSessionLocal() as db:
            drafts = await generate_drafts_for_cluster(db, job.cluster_id)
            await db.commit()
            logger.info("Generated %d drafts for cluster %d", len(drafts), job.cluster_id)

    async def _handle_publish(self, data: dict[str, Any]) -> None:
        job = PublishJob(**data)
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Post).where(Post.id == job.post_id))
            post = result.scalar_one_or_none()
            if post is None:
                raise ValueError(f"Post {job.post_id} not found")

            if post.status != PostStatus.approved:
                raise ValueError(f"Post {job.post_id} is not approved (status: {post.status})")

            draft_result = await db.execute(select(Draft).where(Draft.id == post.draft_id))
            draft = draft_result.scalar_one_or_none()
            if draft is None:
                raise ValueError(f"Draft {post.draft_id} not found")

            platforms_cfg = config.platforms()
            platform_cfg = next((p for p in platforms_cfg if p["platform_id"] == job.platform_id), {})
            platform = build_platform(job.platform_id, platform_cfg.get("config", {}))

            approved_post = ApprovedPost(
                post_id=post.id,
                draft_id=post.draft_id,
                platform_id=job.platform_id,
                content=draft.content,
                approved_by=post.approved_by or "system",
            )

            publish_result = await platform.publish(approved_post)

            post.transition_to(PostStatus.published if publish_result.success else PostStatus.failed)
            post.publish_result = publish_result.model_dump()
            if publish_result.success:
                post.published_at = datetime.now(timezone.utc)

            await db.commit()
            logger.info(
                "Post %d publish result: success=%s status=%s",
                job.post_id, publish_result.success, publish_result.status,
            )


async def _generate_embedding(text: str) -> list[float] | None:
    embedding_cfg = config.get("app", "embeddings") or {}
    provider = embedding_cfg.get("provider", "openai")
    dimensions = embedding_cfg.get("dimensions", 1536)

    if provider == "openai":
        try:
            import openai
            client = openai.AsyncOpenAI()
            model = embedding_cfg.get("model", "text-embedding-3-small")
            resp = await client.embeddings.create(input=text[:8000], model=model)
            return resp.data[0].embedding
        except Exception as exc:
            logger.warning("Embedding generation failed: %s", exc)
            return None
    return None


_worker_instance: BullMQWorker | None = None


def get_worker() -> BullMQWorker:
    global _worker_instance
    if _worker_instance is None:
        redis_url = os.environ.get("REDIS_URL", "redis://localhost:6379")
        _worker_instance = BullMQWorker(redis_url)
    return _worker_instance
