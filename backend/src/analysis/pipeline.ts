import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "../db/database";
import { analysisRuns, rawContent, trendClusters } from "../db/schema";
import { callLLM } from "../llmClient";
import { config } from "../configManager";
import { renderPrompt } from "./promptManager";
import { parseAnalysisOutput } from "./schemas";

export async function runAnalysisPipeline(): Promise<number | null> {
  const appCfg = (config.app()["analysis"] as Record<string, unknown>) ?? {};
  const lookbackDays = (appCfg["lookback_days"] as number) ?? 7;
  const minContent = (appCfg["min_content_for_analysis"] as number) ?? 5;
  const maxClusters = (appCfg["max_clusters_per_run"] as number) ?? 10;

  const since = new Date(Date.now() - lookbackDays * 86400 * 1000);

  const contents = await db
    .select()
    .from(rawContent)
    .where(and(gte(rawContent.ingestedAt, since), eq(rawContent.isAnalysed, false)))
    .orderBy(rawContent.ingestedAt)
    .limit(500);

  if (contents.length < minContent) {
    console.log(`[analysis] Skipping — only ${contents.length} unanalysed items (need ${minContent})`);
    return null;
  }

  console.log(`[analysis] Running on ${contents.length} items`);

  const dateRange = `${since.toISOString().slice(0, 10)} to ${new Date().toISOString().slice(0, 10)}`;
  const contentJson = JSON.stringify(
    contents.map((c) => ({
      id: String(c.id),
      title: c.title,
      body: (c.body ?? "").slice(0, 500),
      url: c.url,
      published_at: c.publishedAt?.toISOString() ?? null,
      engagement_signals: c.engagementSignals,
    })),
    null,
    2
  );

  const { version, prompt } = renderPrompt("analysis", {
    content_count: contents.length,
    date_range: dateRange,
    content_json: contentJson,
  });

  const rawOutput = await callLLM(prompt);
  const output = parseAnalysisOutput(rawOutput);

  const [run] = await db
    .insert(analysisRuns)
    .values({ promptVersion: version, inputCount: contents.length, output })
    .returning({ id: analysisRuns.id });

  const runId = run.id;

  for (const cluster of output.trend_clusters.slice(0, maxClusters)) {
    await db.insert(trendClusters).values({
      analysisRunId: runId,
      topic: cluster.topic,
      patternDescription: cluster.pattern_description,
      tone: cluster.tone,
      recommendedAngles: cluster.recommended_angles,
      score: cluster.score,
      contentIds: cluster.supporting_content_ids,
    });
  }

  await db
    .update(rawContent)
    .set({ isAnalysed: true })
    .where(inArray(rawContent.id, contents.map((c) => c.id)));

  console.log(`[analysis] Run ${runId} complete — ${output.trend_clusters.length} clusters`);
  return runId;
}
