from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import RawContent, Source

router = APIRouter(prefix="/sources", tags=["sources"])


class SourceCreate(BaseModel):
    source_id: str
    source_type: str
    config: dict[str, Any] = {}
    is_active: bool = True
    poll_interval_seconds: int = 3600


class SourceUpdate(BaseModel):
    config: dict[str, Any] | None = None
    is_active: bool | None = None
    poll_interval_seconds: int | None = None


class SourceResponse(BaseModel):
    id: int
    source_id: str
    source_type: str
    config: dict[str, Any]
    is_active: bool
    last_polled_at: datetime | None
    created_at: datetime
    content_count: int = 0

    model_config = {"from_attributes": True}


@router.get("", response_model=list[SourceResponse])
async def list_sources(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Source).order_by(Source.created_at.desc()))
    sources = result.scalars().all()

    counts_result = await db.execute(
        select(RawContent.source_id, func.count(RawContent.id).label("cnt"))
        .group_by(RawContent.source_id)
    )
    counts = {row.source_id: row.cnt for row in counts_result}

    return [
        SourceResponse(
            **{c.name: getattr(s, c.name) for c in Source.__table__.columns},
            content_count=counts.get(s.id, 0),
        )
        for s in sources
    ]


@router.post("", response_model=SourceResponse, status_code=status.HTTP_201_CREATED)
async def create_source(body: SourceCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(select(Source).where(Source.source_id == body.source_id))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail=f"Source '{body.source_id}' already exists")

    source = Source(
        source_id=body.source_id,
        source_type=body.source_type,
        config={**body.config, "poll_interval_seconds": body.poll_interval_seconds},
        is_active=body.is_active,
    )
    db.add(source)
    await db.commit()
    await db.refresh(source)
    return SourceResponse(**{c.name: getattr(source, c.name) for c in Source.__table__.columns})


@router.get("/{source_id}", response_model=SourceResponse)
async def get_source(source_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Source).where(Source.source_id == source_id))
    source = result.scalar_one_or_none()
    if source is None:
        raise HTTPException(status_code=404, detail="Source not found")
    count_result = await db.execute(
        select(func.count(RawContent.id)).where(RawContent.source_id == source.id)
    )
    count = count_result.scalar() or 0
    return SourceResponse(**{c.name: getattr(source, c.name) for c in Source.__table__.columns}, content_count=count)


@router.patch("/{source_id}", response_model=SourceResponse)
async def update_source(source_id: str, body: SourceUpdate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Source).where(Source.source_id == source_id))
    source = result.scalar_one_or_none()
    if source is None:
        raise HTTPException(status_code=404, detail="Source not found")

    if body.config is not None:
        source.config = body.config
    if body.is_active is not None:
        source.is_active = body.is_active
    if body.poll_interval_seconds is not None:
        source.config = {**(source.config or {}), "poll_interval_seconds": body.poll_interval_seconds}

    await db.commit()
    await db.refresh(source)
    return SourceResponse(**{c.name: getattr(source, c.name) for c in Source.__table__.columns})


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(source_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Source).where(Source.source_id == source_id))
    source = result.scalar_one_or_none()
    if source is None:
        raise HTTPException(status_code=404, detail="Source not found")
    await db.delete(source)
    await db.commit()
