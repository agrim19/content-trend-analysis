import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import AsyncGenerator

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes import analysis, approval, content, drafts, publishing, sources
from config_manager import config
from db.database import AsyncSessionLocal
from db.models import Source
from queue.worker import get_worker
from sources.registry import get_source_registry
from sqlalchemy import select

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()
_worker_task: asyncio.Task | None = None


async def _sync_sources_to_db() -> None:
    """Ensure all sources from config/sources.yaml exist in the DB."""
    sources_cfg = config.sources()
    async with AsyncSessionLocal() as db:
        for src_cfg in sources_cfg:
            result = await db.execute(
                select(Source).where(Source.source_id == src_cfg["source_id"])
            )
            existing = result.scalar_one_or_none()
            if existing is None:
                source = Source(
                    source_id=src_cfg["source_id"],
                    source_type=src_cfg["source_type"],
                    config=src_cfg.get("config", {}),
                    is_active=src_cfg.get("is_active", True),
                )
                db.add(source)
                logger.info("Registered source from config: %s", src_cfg["source_id"])
            else:
                existing.is_active = src_cfg.get("is_active", True)
                existing.config = src_cfg.get("config", {})
        await db.commit()


async def _schedule_ingest_jobs() -> None:
    """Schedule a BullMQ ingest job for each active source."""
    worker = get_worker()
    sources_cfg = config.sources()
    for src in sources_cfg:
        if src.get("is_active", True):
            await worker.enqueue("ingest", {
                "source_id": src["source_id"],
                "source_type": src["source_type"],
                "config": src.get("config", {}),
            })
    logger.info("Ingest jobs enqueued for %d active sources", sum(1 for s in sources_cfg if s.get("is_active", True)))


async def _scheduled_analysis() -> None:
    worker = get_worker()
    await worker.enqueue("analysis", {"triggered_by": "scheduler"})
    logger.info("Scheduled analysis job enqueued at %s", datetime.now(timezone.utc).isoformat())


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator:
    global _worker_task

    config.load()
    logger.info("Config loaded")

    get_source_registry()
    logger.info("Source registry initialized")

    worker = get_worker()
    await worker.connect()

    _worker_task = asyncio.create_task(worker.start())

    await _sync_sources_to_db()

    scheduling_cfg = config.get("app", "scheduling") or {}
    if scheduling_cfg.get("enabled", True):
        analysis_interval_hours = scheduling_cfg.get("analysis_interval_hours", 6)
        scheduler.add_job(
            _scheduled_analysis,
            "interval",
            hours=analysis_interval_hours,
            id="analysis_scheduler",
        )
        scheduler.add_job(
            _schedule_ingest_jobs,
            "interval",
            minutes=30,
            id="ingest_scheduler",
        )
        scheduler.start()
        logger.info("Scheduler started")

    config_watch_task = asyncio.create_task(config.watch())

    yield

    scheduler.shutdown(wait=False)
    worker.stop()
    if _worker_task:
        _worker_task.cancel()
    config_watch_task.cancel()
    await worker.disconnect()
    logger.info("Application shutdown complete")


app = FastAPI(
    title="Content Ingestion & Distribution System",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(sources.router, prefix="/api/v1")
app.include_router(content.router, prefix="/api/v1")
app.include_router(analysis.router, prefix="/api/v1")
app.include_router(drafts.router, prefix="/api/v1")
app.include_router(approval.router, prefix="/api/v1")
app.include_router(publishing.router, prefix="/api/v1")


@app.get("/health")
async def health():
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


@app.post("/api/v1/admin/trigger-ingest")
async def trigger_ingest():
    await _schedule_ingest_jobs()
    return {"status": "enqueued"}


@app.post("/api/v1/admin/trigger-analysis")
async def trigger_analysis():
    await _scheduled_analysis()
    return {"status": "enqueued"}
