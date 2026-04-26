# Content Ingestion & Distribution System

A production-grade system for ingesting content from multiple sources, analysing trends with Claude, generating platform-optimised drafts, and publishing through an approval workflow.

## One-command setup

```bash
cp .env.example .env
# Edit .env — at minimum set ANTHROPIC_API_KEY and DB_PASSWORD
docker compose up
```

- API: http://localhost:8000
- UI: http://localhost:3000
- API docs: http://localhost:8000/docs

---

## How to add a new content source

1. Copy `sources/_template.py` to `sources/my_source.py`
2. Set `source_type = "my_source"` on your class
3. Implement `fetch()` — return `list[FetchedContent]`
4. Implement `validate_config()` — return `True` if reachable
5. Add an entry to `config/sources.yaml`:

```yaml
- source_id: "my_source_slug"
  source_type: "my_source"
  is_active: true
  poll_interval_seconds: 3600
  config:
    api_key: "..."   # non-secret config only — secrets go in .env
```

No code changes anywhere else. The registry discovers it on next startup.

---

## How to add a new publishing platform

1. Copy `platforms/_template.py` to `platforms/my_platform.py`
2. Set `platform_id = "my_platform"` on your class
3. Implement three methods:
   - `publish(post) -> PublishResult`
   - `get_status(platform_post_id) -> PostStatus`
   - `validate_credentials() -> bool`
4. Add secrets for the platform to `.env`
5. Add an entry to `config/platforms.yaml`:

```yaml
- platform_id: "my_platform"
  is_active: true
  config:
    character_limit: 500
```

No other changes needed. Drafts will be generated for every active platform.

---

## How to tune a prompt

Edit `config/prompts.yaml`. Each prompt type has a list of versioned entries.

To make a new prompt the active one:

```yaml
prompts:
  analysis:
    - version: "1.1.0"
      is_active: false   # old version — keep for rollback
      content: |
        ...

    - version: "1.2.0"
      is_active: true    # ← flip this flag
      content: |
        Your improved prompt here. Use {content_json}, {content_count},
        {date_range} as placeholders.
```

The system hot-reloads config files every 10 seconds — **no restart required**.

---

## How to change scheduling intervals

Edit `config/app.yaml`:

```yaml
scheduling:
  enabled: true
  analysis_interval_hours: 6   # how often to run trend analysis
  
ingestion:
  batch_size_threshold: 10     # trigger analysis after N new items

analysis:
  lookback_days: 7             # how far back to look for unanalysed content
  score_threshold: 0.5         # minimum cluster score to generate drafts for
```

Hot-reloaded — changes take effect without a restart.

---

## Architecture

```
Sources → [BullMQ ingest queue] → RawContent (pgvector)
                                       ↓
                          [BullMQ analysis queue] → AnalysisRun + TrendClusters
                                                          ↓
                                       [BullMQ generation queue] → Drafts
                                                                      ↓
                                                     Approval UI (Next.js)
                                                                      ↓
                                        [BullMQ publish queue] → Platform connectors
```

### Registry pattern

Every pluggable component (sources, platforms) follows the same pattern:
- `base.py` — abstract interface + typed schemas
- `registry.py` — auto-discovers all subclasses in the folder via `pkgutil`
- `_template.py` — copy-paste starting point

Adding a new implementation = one new file. Zero changes to existing code.

### Config hot-reload

`ConfigManager` watches `config/*.yaml` for file changes every 10 seconds and reloads all config in-place. The scheduler picks up new intervals on next tick; the prompt manager picks up new active prompts on next LLM call.

### Status machine

Posts follow a strict state machine enforced at the model layer:

```
draft → pending_approval → approved → published
                        ↘ rejected
                                   ↘ failed → pending_approval (retry)
```

Invalid transitions raise a `ValueError` before any DB write.

---

## Folder structure

```
config/          YAML config — sources, prompts, platforms, app settings
sources/         Content source implementations (RSS, scraper, ...)
platforms/       Publishing platform connectors (LinkedIn, Twitter, ...)
analysis/        Trend analysis pipeline + prompt manager
drafts/          Draft generation from trend clusters
queue/           BullMQ worker + job definitions
api/             FastAPI app + route handlers
db/              SQLAlchemy models + Alembic migrations
ui/              Next.js approval UI
```
# content-trend-analysis
