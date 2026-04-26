from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import AnalysisRun, TrendCluster

router = APIRouter(prefix="/analysis", tags=["analysis"])


class TrendClusterResponse(BaseModel):
    id: int
    analysis_run_id: int
    topic: str
    pattern_description: str
    tone: str | None
    recommended_angles: list[str]
    score: float
    content_ids: list[str]
    created_at: datetime

    model_config = {"from_attributes": True}


class AnalysisRunResponse(BaseModel):
    id: int
    prompt_version: str
    input_count: int
    output: dict
    ran_at: datetime
    clusters: list[TrendClusterResponse] = []

    model_config = {"from_attributes": True}


@router.get("/runs", response_model=list[AnalysisRunResponse])
async def list_runs(limit: int = 20, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(AnalysisRun).order_by(AnalysisRun.ran_at.desc()).limit(limit)
    )
    runs = result.scalars().all()
    out = []
    for run in runs:
        clusters_result = await db.execute(
            select(TrendCluster).where(TrendCluster.analysis_run_id == run.id)
        )
        clusters = clusters_result.scalars().all()
        out.append(AnalysisRunResponse(
            id=run.id,
            prompt_version=run.prompt_version,
            input_count=run.input_count,
            output=run.output,
            ran_at=run.ran_at,
            clusters=clusters,
        ))
    return out


@router.get("/runs/{run_id}", response_model=AnalysisRunResponse)
async def get_run(run_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(AnalysisRun).where(AnalysisRun.id == run_id))
    run = result.scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=404, detail="Analysis run not found")
    clusters_result = await db.execute(
        select(TrendCluster).where(TrendCluster.analysis_run_id == run.id)
    )
    return AnalysisRunResponse(
        id=run.id,
        prompt_version=run.prompt_version,
        input_count=run.input_count,
        output=run.output,
        ran_at=run.ran_at,
        clusters=clusters_result.scalars().all(),
    )


@router.get("/clusters", response_model=list[TrendClusterResponse])
async def list_clusters(
    min_score: float = 0.0,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(TrendCluster)
        .where(TrendCluster.score >= min_score)
        .order_by(TrendCluster.score.desc())
        .limit(limit)
    )
    return result.scalars().all()
