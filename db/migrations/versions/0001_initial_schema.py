"""initial schema

Revision ID: 0001
Revises:
Create Date: 2024-01-01 00:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "sources",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("source_id", sa.String(255), nullable=False),
        sa.Column("source_type", sa.String(100), nullable=False),
        sa.Column("config", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("last_polled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_id"),
    )
    op.create_index("ix_sources_source_id", "sources", ["source_id"])

    op.create_table(
        "raw_content",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("source_id", sa.BigInteger(), nullable=False),
        sa.Column("external_id", sa.String(512), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("engagement_signals", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("embedding", Vector(1536), nullable=True),
        sa.Column("ingested_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("is_analysed", sa.Boolean(), nullable=False, server_default="false"),
        sa.ForeignKeyConstraint(["source_id"], ["sources.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_raw_content_source_id", "raw_content", ["source_id"])
    op.create_index("ix_raw_content_external_id", "raw_content", ["external_id"])

    op.create_table(
        "analysis_runs",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("prompt_version", sa.String(50), nullable=False),
        sa.Column("input_count", sa.Integer(), nullable=False),
        sa.Column("output", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("ran_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "trend_clusters",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("analysis_run_id", sa.BigInteger(), nullable=False),
        sa.Column("topic", sa.Text(), nullable=False),
        sa.Column("pattern_description", sa.Text(), nullable=False),
        sa.Column("tone", sa.String(100), nullable=True),
        sa.Column("recommended_angles", sa.ARRAY(sa.Text()), nullable=False, server_default="{}"),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("content_ids", sa.ARRAY(sa.Text()), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.ForeignKeyConstraint(["analysis_run_id"], ["analysis_runs.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trend_clusters_analysis_run_id", "trend_clusters", ["analysis_run_id"])

    post_status = postgresql.ENUM(
        "draft", "pending_approval", "approved", "published", "failed", "rejected",
        name="poststatus"
    )
    post_status.create(op.get_bind())

    op.create_table(
        "drafts",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("trend_cluster_id", sa.BigInteger(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("platform_id", sa.String(100), nullable=False),
        sa.Column("status", postgresql.ENUM("draft", "pending_approval", "approved", "published", "failed", "rejected", name="poststatus", create_type=False), nullable=False, server_default="draft"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.ForeignKeyConstraint(["trend_cluster_id"], ["trend_clusters.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_drafts_trend_cluster_id", "drafts", ["trend_cluster_id"])

    op.create_table(
        "posts",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("draft_id", sa.BigInteger(), nullable=False),
        sa.Column("platform_id", sa.String(100), nullable=False),
        sa.Column("status", postgresql.ENUM("draft", "pending_approval", "approved", "published", "failed", "rejected", name="poststatus", create_type=False), nullable=False, server_default="draft"),
        sa.Column("approved_by", sa.String(255), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("publish_result", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.ForeignKeyConstraint(["draft_id"], ["drafts.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_posts_draft_id", "posts", ["draft_id"])

    prompt_type = postgresql.ENUM("analysis", "draft_generation", name="prompttype")
    prompt_type.create(op.get_bind())

    op.create_table(
        "prompt_versions",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("prompt_type", postgresql.ENUM("analysis", "draft_generation", name="prompttype", create_type=False), nullable=False),
        sa.Column("version", sa.String(50), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("prompt_versions")
    op.execute("DROP TYPE IF EXISTS prompttype")
    op.drop_table("posts")
    op.drop_table("drafts")
    op.execute("DROP TYPE IF EXISTS poststatus")
    op.drop_table("trend_clusters")
    op.drop_table("analysis_runs")
    op.drop_table("raw_content")
    op.drop_table("sources")
    op.execute("DROP EXTENSION IF EXISTS vector")
