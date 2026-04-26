CREATE EXTENSION IF NOT EXISTS vector;

DO $$ BEGIN
  CREATE TYPE poststatus AS ENUM ('draft','pending_approval','approved','published','failed','rejected');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE prompttype AS ENUM ('analysis','draft_generation');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS sources (
  id BIGSERIAL PRIMARY KEY,
  source_id VARCHAR(255) NOT NULL UNIQUE,
  source_type VARCHAR(100) NOT NULL,
  config JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_polled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_sources_source_id ON sources (source_id);

CREATE TABLE IF NOT EXISTS raw_content (
  id BIGSERIAL PRIMARY KEY,
  source_id BIGINT NOT NULL REFERENCES sources(id),
  external_id VARCHAR(512) NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  published_at TIMESTAMPTZ,
  engagement_signals JSONB NOT NULL DEFAULT '{}',
  embedding vector(1536),
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_analysed BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS ix_raw_content_source_id ON raw_content (source_id);
CREATE INDEX IF NOT EXISTS ix_raw_content_external_id ON raw_content (external_id);

CREATE TABLE IF NOT EXISTS analysis_runs (
  id BIGSERIAL PRIMARY KEY,
  prompt_version VARCHAR(50) NOT NULL,
  input_count INTEGER NOT NULL,
  output JSONB NOT NULL DEFAULT '{}',
  ran_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trend_clusters (
  id BIGSERIAL PRIMARY KEY,
  analysis_run_id BIGINT NOT NULL REFERENCES analysis_runs(id),
  topic TEXT NOT NULL,
  pattern_description TEXT NOT NULL,
  tone VARCHAR(100),
  recommended_angles JSONB NOT NULL DEFAULT '[]',
  score REAL NOT NULL,
  content_ids JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_trend_clusters_analysis_run_id ON trend_clusters (analysis_run_id);

CREATE TABLE IF NOT EXISTS drafts (
  id BIGSERIAL PRIMARY KEY,
  trend_cluster_id BIGINT NOT NULL REFERENCES trend_clusters(id),
  content TEXT NOT NULL,
  platform_id VARCHAR(100) NOT NULL,
  status poststatus NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_drafts_trend_cluster_id ON drafts (trend_cluster_id);

CREATE TABLE IF NOT EXISTS posts (
  id BIGSERIAL PRIMARY KEY,
  draft_id BIGINT NOT NULL REFERENCES drafts(id),
  platform_id VARCHAR(100) NOT NULL,
  status poststatus NOT NULL DEFAULT 'draft',
  approved_by VARCHAR(255),
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  publish_result JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_posts_draft_id ON posts (draft_id);

CREATE TABLE IF NOT EXISTS prompt_versions (
  id BIGSERIAL PRIMARY KEY,
  prompt_type prompttype NOT NULL,
  version VARCHAR(50) NOT NULL,
  content TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
