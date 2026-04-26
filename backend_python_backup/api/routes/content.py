from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import RawContent, Source

router = APIRouter(prefix="/content", tags=["content"])


class RawContentResponse(BaseModel):
    id: int
    source_id: int
    external_id: str
    title: str
    body: str
    url: str | None
    published_at: datetime | None
    engagement_signals: dict
    is_analysed: bool
    ingested_at: datetime

    model_config = {"from_attributes": True}


@router.get("", response_model=list[RawContentResponse])
async def list_content(
    source_id: str | None = Query(None),
    is_analysed: bool | None = Query(None),
    limit: int = Query(50, le=200),
    offset: int = Query(0),
    db: AsyncSession = Depends(get_db),
):
    query = select(RawContent).order_by(RawContent.ingested_at.desc()).limit(limit).offset(offset)

    if source_id is not None:
        result = await db.execute(select(Source.id).where(Source.source_id == source_id))
        src_id = result.scalar_one_or_none()
        if src_id is None:
            raise HTTPException(status_code=404, detail=f"Source '{source_id}' not found")
        query = query.where(RawContent.source_id == src_id)

    if is_analysed is not None:
        query = query.where(RawContent.is_analysed == is_analysed)

    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{content_id}", response_model=RawContentResponse)
async def get_content(content_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(RawContent).where(RawContent.id == content_id))
    item = result.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Content not found")
    return item
