from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import Post, PostStatus
from queue.worker import get_worker

router = APIRouter(prefix="/publishing", tags=["publishing"])


class PublishRequest(BaseModel):
    platform_id: str | None = None


class PostSummaryResponse(BaseModel):
    id: int
    draft_id: int
    platform_id: str
    status: PostStatus
    approved_by: str | None
    approved_at: datetime | None
    published_at: datetime | None
    publish_result: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


@router.post("/{post_id}/publish", response_model=PostSummaryResponse)
async def enqueue_publish(post_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    if post.status != PostStatus.approved:
        raise HTTPException(
            status_code=400,
            detail=f"Post must be in 'approved' state to publish (current: {post.status})",
        )

    worker = get_worker()
    await worker.enqueue("publish", {"post_id": post_id, "platform_id": post.platform_id})
    return post


@router.get("", response_model=list[PostSummaryResponse])
async def list_published(
    status: PostStatus | None = None,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
):
    statuses = [status] if status else [PostStatus.published, PostStatus.failed, PostStatus.approved]
    result = await db.execute(
        select(Post)
        .where(Post.status.in_(statuses))
        .order_by(Post.updated_at.desc())
        .limit(limit)
    )
    return result.scalars().all()


@router.get("/{post_id}", response_model=PostSummaryResponse)
async def get_post(post_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    return post
