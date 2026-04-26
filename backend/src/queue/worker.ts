import { Queue, Worker, Job } from "bullmq";
import { eq } from "drizzle-orm";
import { db } from "../db/database";
import { drafts, posts, rawContent, sources, trendClusters } from "../db/schema";
import { buildSource } from "../sources/registry";
import { buildPlatform } from "../platforms/registry";
import { runAnalysisPipeline } from "../analysis/pipeline";
import { generateDraftsForCluster } from "../drafts/generator";
import { generateEmbedding, isArticleRelevant } from "../llmClient";
import { config } from "../configManager";
import type { IngestJobData, AnalysisJobData, GenerationJobData, PublishJobData } from "./jobs";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const connection = { url: REDIS_URL };

const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential" as const, delay: 1000 },
  removeOnComplete: { count: 100 },
  removeOnFail: false,
};

export const ingestQueue = new Queue("ingest", { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS });
export const analysisQueue = new Queue("analysis", { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS });
export const generationQueue = new Queue("generation", { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS });
export const publishQueue = new Queue("publish", { connection, defaultJobOptions: DEFAULT_JOB_OPTIONS });

async function handleIngest(job: Job<IngestJobData>) {
  const { sourceId, sourceType, config: srcConfig } = job.data;

  const [dbSource] = await db.select().from(sources).where(eq(sources.sourceId, sourceId)).limit(1);
  if (!dbSource) {
    console.warn(`[ingest] Source ${sourceId} not in DB`);
    return;
  }

  const source = buildSource(sourceType, sourceId, srcConfig);
  const since = dbSource.lastPolledAt ?? undefined;
  const items = await source.fetch(since);

  let newCount = 0;
  for (const item of items) {
    const [existing] = await db
      .select({ id: rawContent.id })
      .from(rawContent)
      .where(eq(rawContent.externalId, item.externalId))
      .limit(1);

    if (existing) continue;

    const relevant = await isArticleRelevant(item.title, item.body);
    if (!relevant) {
      console.log(`[ingest] Skipping irrelevant article: "${item.title}"`);
      continue;
    }

    const embedding = await generateEmbedding(`${item.title} ${item.body.slice(0, 500)}`);
    if (embedding === null) {
      console.warn(`[ingest] Skipping article "${item.title}" — embedding generation failed`);
      continue;
    }

    await db.insert(rawContent).values({
      sourceId: dbSource.id,
      externalId: item.externalId,
      title: item.title,
      body: item.body,
      url: item.url ?? null,
      publishedAt: item.publishedAt ?? null,
      engagementSignals: item.engagementSignals,
      embedding,
    });
    newCount++;
  }

  await db
    .update(sources)
    .set({ lastPolledAt: new Date() })
    .where(eq(sources.id, dbSource.id));

  console.log(`[ingest] ${sourceId}: ${newCount} new items`);

  const threshold = (config.app()["ingestion"] as Record<string, unknown>)?.["batch_size_threshold"] as number ?? 10;
  if (newCount >= threshold) {
    await analysisQueue.add("analysis", { triggeredBy: `ingest:${sourceId}` });
  }
}

async function handleAnalysis(job: Job<AnalysisJobData>) {
  const runId = await runAnalysisPipeline();
  if (runId === null) return;

  const clusters = await db
    .select()
    .from(trendClusters)
    .where(eq(trendClusters.analysisRunId, runId));

  for (const cluster of clusters) {
    await generationQueue.add("generation", { clusterId: cluster.id, analysisRunId: runId });
  }
}

async function handleGeneration(job: Job<GenerationJobData>) {
  const draftIds = await generateDraftsForCluster(job.data.clusterId);
  console.log(`[generation] Created ${draftIds.length} drafts for cluster ${job.data.clusterId}`);
}

async function handlePublish(job: Job<PublishJobData>) {
  const { postId, platformId } = job.data;

  const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!post) throw new Error(`Post ${postId} not found`);
  if (post.status !== "approved") throw new Error(`Post ${postId} is not approved (status: ${post.status})`);

  const [draft] = await db.select().from(drafts).where(eq(drafts.id, post.draftId)).limit(1);
  if (!draft) throw new Error(`Draft ${post.draftId} not found`);

  const platformCfg = config.platforms().find((p) => p["platform_id"] === platformId) ?? {};
  const platform = buildPlatform(platformId, (platformCfg["config"] as Record<string, unknown>) ?? {});

  const result = await platform.publish({
    postId: post.id,
    draftId: post.draftId,
    platformId,
    content: draft.content,
    approvedBy: post.approvedBy ?? "system",
  });

  await db
    .update(posts)
    .set({
      status: result.success ? "published" : "failed",
      publishResult: result,
      publishedAt: result.success ? new Date() : undefined,
      updatedAt: new Date(),
    })
    .where(eq(posts.id, postId));

  console.log(`[publish] Post ${postId}: success=${result.success} status=${result.status}`);
}

const workerOptions = { connection, concurrency: 5 };

export function startWorkers() {
  const ingestWorker = new Worker("ingest", handleIngest, workerOptions);
  const analysisWorker = new Worker("analysis", handleAnalysis, { ...workerOptions, concurrency: 1 });
  const generationWorker = new Worker("generation", handleGeneration, workerOptions);
  const publishWorker = new Worker("publish", handlePublish, workerOptions);

  const workers = [ingestWorker, analysisWorker, generationWorker, publishWorker];

  for (const w of workers) {
    w.on("completed", (job) => console.log(`[queue] Job ${job.id} (${job.name}) completed`));
    w.on("failed", (job, err) =>
      console.error(`[queue] Job ${job?.id} (${job?.name}) failed: ${err.message}`)
    );
  }

  console.log("[queue] Workers started");
  return workers;
}

export async function enqueueIngestJobs() {
  const activeSources = config.sources().filter((s) => s["is_active"] !== false);
  for (const src of activeSources) {
    await ingestQueue.add("ingest", {
      sourceId: src["source_id"],
      sourceType: src["source_type"],
      config: (src["config"] as Record<string, unknown>) ?? {},
    });
  }
  console.log(`[queue] Enqueued ingest jobs for ${activeSources.length} sources`);
}

export async function enqueueAnalysisJob() {
  await analysisQueue.add("analysis", { triggeredBy: "scheduler" });
  console.log("[queue] Analysis job enqueued");
}
