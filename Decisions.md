# Architecture Decisions

A running log of decisions made, why, and what alternatives were considered.

---

## Clustering Algorithm

### How It Works — Full Steps

```
INGEST (runs every 30 min)
─────────────────────────────────────────────────────
1. Fetch articles from each source starting from lastPolledAt timestamp
   → only new articles, no re-fetching old ones
   → externalId dedup as fallback safety net
2. For each new article, generate a vector embedding (1536 dimensions, OpenAI text-embedding-3-small)
   → if embedding generation fails, skip the article (do not store null)
3. Store article + embedding in DB, mark isAnalysed = false
4. Update lastPolledAt per source after successful fetch


ANALYSIS (runs every 6 hours)
─────────────────────────────────────────────────────
Input: all articles in DB where isAnalysed = false

Step 1 — Minimum check
  → Need at least 100 articles (prod) or 16 articles (dev) to run
  → If below threshold, skip this run entirely

Step 2 — K-Means Clustering (pure math, no LLM)
  → Pull all unanalyzed article vectors into memory
  → Run k-means with K = 5 (configurable: analysis.k in app.yaml)
  → Each article gets assigned to one of 5 clusters
  → Each cluster has a centroid (mathematical average of all its vectors)
  → Done in-memory, fast, cheap, deterministic

Step 3 — Silhouette Scoring (per article)
  → For every article, compute silhouette score:
      s = (b - a) / max(a, b)
      a = avg distance to other articles in SAME cluster
      b = avg distance to articles in NEAREST OTHER cluster
  → Score range: -1 to +1
      +1 = clearly belongs here, far from all other clusters
       0 = sitting on the border between two clusters
      -1 = actually closer to another cluster, misplaced

Step 4 — Article-level filter
  → Drop any article with silhouette score < 0
  → These articles don't cleanly belong to this cluster

Step 5 — Cluster-level filter (applied after article drops)
  Check A: remaining articles in cluster < 10% of total input articles → DROP cluster
           (not enough articles talking about this topic)
  Check B: mean silhouette of remaining articles ≤ 0.5 → DROP cluster
           (remaining articles still not cohesive enough)
  Both checks must pass for a cluster to survive.

Step 6 — Pick representatives
  → From surviving articles in each cluster, sort by cosine distance to centroid
  → Take the 5 closest (most "average" members of the group)
  → These 5 best represent what the cluster is about

Step 7 — LLM call per cluster (small, cheap)
  → Send the 5 representative articles to LLM
  → Ask: "label this cluster, describe the pattern, suggest content angles"
  → One call per cluster, ~1-2k tokens each (vs 60k tokens for the old approach)

Step 8 — Mark processed
  → All input articles marked isAnalysed = true


DRAFT GENERATION (triggered after analysis)
─────────────────────────────────────────────────────
→ For each surviving cluster, generate one draft post per active platform
→ Uses the cluster topic, pattern, and angles from Step 7
→ One LLM call per cluster per platform
→ Drafts land in approval queue for human review
```

---

### Key Parameters (all configurable in app.yaml)

| Parameter | Value | What it controls |
|---|---|---|
| `analysis.k` | 5 | Number of clusters per run |
| `analysis.representatives_per_cluster` | 5 | Articles sent to LLM per cluster |
| `analysis.min_cluster_size_pct` | 0.10 | Minimum cluster size (10% of input) |
| `analysis.silhouette_threshold` | 0.5 | Minimum mean silhouette to keep cluster |
| `analysis.min_content_for_analysis` | 100 (prod) / 16 (dev) | Minimum articles before run starts |

---

### Why These Choices

**Why k-means over LLM-based grouping:**
Old approach sent all articles in one giant prompt (~60k tokens per run). Expensive, non-deterministic, hits context limits at scale. K-means is pure math — free, fast, always produces the same result for the same input.

**Why silhouette score over inertia (MSE):**
Inertia only measures how tight a cluster is internally. Silhouette measures both tightness AND separation from other clusters. Two clusters about "AI funding" and "AI valuations" sitting right next to each other would have good inertia but bad silhouette — they'd generate near-identical posts. Silhouette catches this, inertia doesn't. Also inertia always improves as K increases so it can't be used to compare quality across runs.

**Why median wasn't used for cluster threshold:**
Article-level filter (drop silhouette < 0) is applied first. After dropping misplaced articles, mean is no longer polluted by outliers so mean is sufficient. Median would hide the same problem at a different layer.

**Why in-memory clustering over DB-side:**
pgvector supports clustering via pg_kmeans or recursive CTEs but significantly more complex. At current scale (hundreds to low thousands per run), in-memory is fast and cheap. Revisit when per-run article count consistently exceeds ~50k.

**Why K = fixed number:**
You don't want 40 clusters — you want a predictable number of high-quality drafts per run. Forcing K=5 gives the 5 strongest groupings even if the data has more natural clusters.

---

### Alternatives Considered

- **HDBSCAN**: Density-based, no K needed, discovers cluster count from data, marks outliers as noise. Better mathematically but harder to implement. Good future option if fixed K feels too rigid.
- **Elbow method**: Run k-means for K=2..N, pick K at the "elbow" of the inertia curve. Principled automatic K selection but adds complexity and multiple passes over data.
- **LLM scoring**: Ask LLM to rate each cluster 0-1. Dropped in favour of silhouette — math-based scoring is objective, free, and doesn't add an extra LLM call per cluster.

---

## Ingest Layer

### Decision: LLM relevance filter per article before embedding generation

**Problem:** Sources like Bloomberg or WSJ cover finance heavily but also general news. Without filtering, irrelevant articles (tech releases, sports, politics) would pollute the embedding space and corrupt clustering.

**Why not keyword filter:**
Too strict. Keywords like "RSU" or "vesting" would miss relevant articles that don't use those exact terms — e.g. "a founder's equity diluted after Series B" is relevant but contains no RSU keywords. Finance content is contextual, not keyword-driven.

**Why not reference vector similarity:**
Requires embedding the article first (so you pay for the embedding regardless). Also unreliable for multi-concept domains — combining "RSU", "equity compensation", "wealth management" into one reference sentence creates a blended vector that may not match any single-topic article well.

**Decided approach:**
One LLM call per article (gpt-4o-mini), returns yes/no on domain relevance. Only survivors get embeddings generated. Cost is negligible (~$0.006 per 500 articles at gpt-4o-mini pricing).

**Why not batch multiple articles per LLM call:**
Batching doesn't save tokens — total input is identical. It makes the task harder for the LLM (track N articles, return structured JSON with IDs) and introduces more failure modes. One call per article = simpler prompt, reliable yes/no output.

**Why relevance check before embedding (not after):**
Embedding generation costs money. Filtering first means we never pay for embeddings on irrelevant articles.

---

### Decision: L2 normalize embeddings before storing in DB

After generating an embedding, divide each element by the vector's magnitude so the resulting vector has length = 1 (unit vector). Store the normalized vector.

**Why:** Long articles and short articles about the same topic produce embeddings pointing in the same *direction* but with different *magnitudes* (more text = larger values). K-means with Euclidean distance on un-normalized vectors clusters by magnitude as much as topic. After L2 normalization all vectors have magnitude 1, so only direction matters — and direction = topic similarity.

The `l2normalize` step in `clustering.ts` is removed since vectors from DB are already unit vectors.

---

### Final ingest pipeline

```
fetch articles (raw text)
      ↓
LLM relevance check — 1 call per article, yes/no
drop "no" articles (no embedding generated)
      ↓
generate embedding for survivors
      ↓
L2 normalize the vector
      ↓
store normalized vector + original raw text in DB
```

---

### Decision: lastPolledAt as fetch window, externalId as fallback

Each source in DB stores `lastPolledAt`. Ingest fetches articles published after that timestamp only. After a successful run, `lastPolledAt` is updated.

`externalId` dedup remains as a safety net for edge cases (clock drift, API inconsistencies, manual re-runs).

**Why not a fixed lookback window (e.g. 7 days):**
Fixed window means if the analyser was down for 8 days, articles from day 1-8 are silently skipped forever. `lastPolledAt` has no such gap — it always picks up exactly where it left off.

---

## Analysis Layer

### Decision: isAnalysed flag, no date filter

Analysis queries `WHERE isAnalysed = false` only. No date window. Every unanalyzed article gets processed eventually. If the analyser was down for a week it catches up on everything it missed.

`isAnalysed` is an internal DB concern — completely separate from the ingest layer. The ingest layer does not use or set this flag.

---

## Analysis Pipeline

### Decision: In-memory k-means clustering over raw LLM-based grouping

See Clustering Algorithm section above.

---

## LLM Provider

### Decision: Config-switchable provider (OpenAI / Anthropic)

`config/app.yaml` has `llm.provider` and `llm.model`. Switching providers requires zero code changes. Currently set to `openai` / `gpt-4o-mini`.

`llmClient.ts` lazy-loads the SDK for whichever provider is configured.

---

## Backend Language

### Decision: Node.js (TypeScript) over Python

Python backend exists at `backend_python_backup/` as a reference. Node.js rewrite uses Fastify v5, Drizzle ORM, BullMQ, node-cron, chokidar.

**Why:** Unified language with the Next.js frontend, better async performance for I/O-heavy pipeline work.

---

## Config Management

### Decision: YAML config files at repo root `/config`, not inside `/backend`

Intentionally outside the backend directory so non-developers (content strategists) can edit sources, prompts, and platform settings without touching code. Config is hot-reloaded via chokidar — no restart needed for most changes.

**Files:**
- `config/app.yaml` — LLM provider, scheduling intervals, analysis thresholds
- `config/sources.yaml` — RSS feeds and scrapers (add new source = add one block here)
- `config/platforms.yaml` — LinkedIn, Twitter settings
- `config/prompts.yaml` — versioned LLM prompts, swap active version without code change

---

## Source / Platform Registry Pattern

### Decision: One file per fetch strategy, not one file per source

`sources/rssGeneric.ts` handles all RSS sources. `sources/scraperGeneric.ts` handles all HTML scrapers. Per-source differences (URL, selectors, limits) live in `config/sources.yaml`.

Adding a new RSS source = add one block in YAML. Adding a genuinely new fetch mechanism (e.g. Twitter API, Reddit API) = add one new TypeScript file + register it.

Same pattern applies to platforms.
