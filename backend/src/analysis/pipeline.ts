import { and, eq, isNotNull, inArray } from "drizzle-orm";
import { db } from "../db/database";
import { analysisRuns, rawContent, trendClusters } from "../db/schema";
import { callLLM } from "../llmClient";
import { config } from "../configManager";
import { renderPrompt } from "./promptManager";
import { clusterVectors } from "./clustering";

interface ClusterLLMOutput {
  topic: string;
  pattern_description: string;
  tone: string;
  recommended_angles: string[];
}

function parseClusterOutput(raw: string): ClusterLLMOutput {
  let text = raw.trim();
  if (text.startsWith("```")) {
    const lines = text.split("\n");
    const end = lines[lines.length - 1].trim() === "```" ? lines.length - 1 : lines.length;
    text = lines.slice(1, end).join("\n");
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end !== -1) text = text.slice(start, end + 1);
  const parsed = JSON.parse(text) as ClusterLLMOutput;
  if (!parsed.topic) throw new Error("Missing topic in cluster LLM output");
  return parsed;
}

export async function runAnalysisPipeline(): Promise<number | null> {
  const appCfg = (config.app()["analysis"] as Record<string, unknown>) ?? {};
  const k = (appCfg["k"] as number) ?? 5;
  const representativesPerCluster = (appCfg["representatives_per_cluster"] as number) ?? 5;
  const minClusterSizePct = (appCfg["min_cluster_size_pct"] as number) ?? 0.1;
  const silhouetteThreshold = (appCfg["silhouette_threshold"] as number) ?? 0.5;
  const minContent =
    process.env.APP_ENV === "dev"
      ? 16
      : (appCfg["min_content_for_analysis"] as number) ?? 100;

  const contents = await db
    .select()
    .from(rawContent)
    .where(and(eq(rawContent.isAnalysed, false), isNotNull(rawContent.embedding)))
    .orderBy(rawContent.ingestedAt);

  if (contents.length < minContent) {
    console.log(`[analysis] Skipping — ${contents.length} unanalysed items (need ${minContent})`);
    return null;
  }

  console.log(`[analysis] Running on ${contents.length} items, K=${k}`);

  const vectors = contents.map((c) => c.embedding as number[]);
  const clusters = clusterVectors(vectors, k, representativesPerCluster);

  const minClusterSize = Math.max(1, Math.floor(contents.length * minClusterSizePct));

  const validClusters = clusters.filter((cl) => {
    if (cl.members.length < minClusterSize) {
      console.log(`[analysis] Dropping cluster: size ${cl.members.length} < min ${minClusterSize}`);
      return false;
    }
    if (cl.meanSilhouette <= silhouetteThreshold) {
      console.log(`[analysis] Dropping cluster: silhouette ${cl.meanSilhouette.toFixed(3)} <= ${silhouetteThreshold}`);
      return false;
    }
    return true;
  });

  console.log(`[analysis] ${validClusters.length}/${clusters.length} clusters passed filters`);

  if (validClusters.length === 0) {
    console.log("[analysis] No valid clusters — aborting run");
    return null;
  }

  const [run] = await db
    .insert(analysisRuns)
    .values({
      promptVersion: "2.0.0",
      inputCount: contents.length,
      output: { clusterCount: validClusters.length, totalClusters: clusters.length },
    })
    .returning({ id: analysisRuns.id });

  const runId = run.id;

  for (const cluster of validClusters) {
    const representativeArticles = cluster.representatives.map((idx) => {
      const c = contents[idx];
      return {
        id: String(c.id),
        title: c.title,
        body: (c.body ?? "").slice(0, 400),
        url: c.url,
      };
    });

    try {
      const { prompt } = renderPrompt("cluster_analysis", {
        articles_json: JSON.stringify(representativeArticles, null, 2),
        article_count: representativeArticles.length,
      });

      const rawOutput = await callLLM(prompt);
      const output = parseClusterOutput(rawOutput);

      const representativeIds = cluster.representatives.map((idx) => String(contents[idx].id));

      await db.insert(trendClusters).values({
        analysisRunId: runId,
        topic: output.topic,
        patternDescription: output.pattern_description,
        tone: output.tone,
        recommendedAngles: output.recommended_angles,
        score: cluster.meanSilhouette,
        contentIds: representativeIds,
      });

      console.log(`[analysis] Cluster "${output.topic}" — silhouette ${cluster.meanSilhouette.toFixed(3)}`);
    } catch (err) {
      console.error(`[analysis] Failed to label cluster:`, err);
    }
  }

  await db
    .update(rawContent)
    .set({ isAnalysed: true })
    .where(inArray(rawContent.id, contents.map((c) => c.id)));

  console.log(`[analysis] Run ${runId} complete`);
  return runId;
}
