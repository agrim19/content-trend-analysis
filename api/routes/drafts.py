from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import Draft, PostStatus

router = APIRouter(prefix="/drafts", tags=["drafts"])


class DraftResponse(BaseModel):
    id: int
    trend_cluster_id: int
    content: str
    platform_id: str
    status: PostStatus
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DraftUpdate(BaseModel):
    content: str


@router.get("", response_model=list[DraftResponse])
async def list_drafts(
    status: PostStatus | None = None,
    platform_id: str | None = None,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
):
    query = select(Draft).order_by(Draft.created_at.desc()).limit(limit)
    if status is not None:
        query = query.where(Draft.status == status)
    if platform_id is not None:
        query = query.where(Draft.platform_id == platform_id)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/{draft_id}", response_model=DraftResponse)
async def get_draft(draft_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Draft).where(Draft.id == draft_id))
    draft = result.scalar_one_or_none()
    if draft is None:
        raise HTTPException(status_code=404, detail="Draft not found")
    return draft


@router.patch("/{draft_id}", response_model=DraftResponse)
async def update_draft(draft_id: int, body: DraftUpdate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Draft).where(Draft.id == draft_id))
    draft = result.scalar_one_or_none()
    if draft is None:
        raise HTTPException(status_code=404, detail="Draft not found")

    if draft.status not in (PostStatus.draft, PostStatus.pending_approval):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot edit draft with status '{draft.status}'",
        )

    draft.content = body.content
    await db.commit()
    await db.refresh(draft)
    return draft
