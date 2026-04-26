from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import Draft, Post, PostStatus, TrendCluster

router = APIRouter(prefix="/approval", tags=["approval"])


class PostResponse(BaseModel):
    id: int
    draft_id: int
    platform_id: str
    status: PostStatus
    approved_by: str | None
    approved_at: datetime | None
    published_at: datetime | None
    publish_result: dict[str, Any]
    created_at: datetime
    draft_content: str = ""
    trend_topic: str = ""

    model_config = {"from_attributes": True}


class ApproveRequest(BaseModel):
    approved_by: str = "reviewer"
    edited_content: str | None = None


class RejectRequest(BaseModel):
    reason: str = ""


async def _enrich_post(post: Post, db: AsyncSession) -> PostResponse:
    draft_result = await db.execute(select(Draft).where(Draft.id == post.draft_id))
    draft = draft_result.scalar_one_or_none()

    topic = ""
    if draft:
        cluster_result = await db.execute(
            select(TrendCluster).where(TrendCluster.id == draft.trend_cluster_id)
        )
        cluster = cluster_result.scalar_one_or_none()
        if cluster:
            topic = cluster.topic

    return PostResponse(
        id=post.id,
        draft_id=post.draft_id,
        platform_id=post.platform_id,
        status=post.status,
        approved_by=post.approved_by,
        approved_at=post.approved_at,
        published_at=post.published_at,
        publish_result=post.publish_result,
        created_at=post.created_at,
        draft_content=draft.content if draft else "",
        trend_topic=topic,
    )


@router.get("/queue", response_model=list[PostResponse])
async def get_approval_queue(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Post)
        .where(Post.status == PostStatus.pending_approval)
        .order_by(Post.created_at.asc())
    )
    posts = result.scalars().all()
    return [await _enrich_post(p, db) for p in posts]


@router.get("/{post_id}", response_model=PostResponse)
async def get_post(post_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    return await _enrich_post(post, db)


@router.post("/{post_id}/approve", response_model=PostResponse)
async def approve_post(post_id: int, body: ApproveRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")

    try:
        post.transition_to(PostStatus.approved)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    post.approved_by = body.approved_by
    post.approved_at = datetime.now(timezone.utc)

    if body.edited_content:
        draft_result = await db.execute(select(Draft).where(Draft.id == post.draft_id))
        draft = draft_result.scalar_one_or_none()
        if draft:
            draft.content = body.edited_content

    await db.commit()
    return await _enrich_post(post, db)


@router.post("/{post_id}/reject", response_model=PostResponse)
async def reject_post(post_id: int, body: RejectRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Post).where(Post.id == post_id))
    post = result.scalar_one_or_none()
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")

    try:
        post.transition_to(PostStatus.rejected)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    post.publish_result = {**post.publish_result, "rejection_reason": body.reason}
    await db.commit()
    return await _enrich_post(post, db)
