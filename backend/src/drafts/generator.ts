import { eq, inArray } from "drizzle-orm";
import { db } from "../db/database";
import { drafts, posts, rawContent, trendClusters } from "../db/schema";
import { callLLM } from "../llmClient";
import { config } from "../configManager";
import { renderPrompt } from "../analysis/promptManager";
import { extractJson } from "../analysis/schemas";

export async function generateDraftsForCluster(clusterId: number): Promise<number[]> {
  const [cluster] = await db
    .select()
    .from(trendClusters)
    .where(eq(trendClusters.id, clusterId))
    .limit(1);

  if (!cluster) throw new Error(`TrendCluster ${clusterId} not found`);

  const activePlatforms = config.platforms().filter((p) => p["is_active"] !== false);

  let supportingContent: string = "(no supporting content)";
  const rawIds = ((cluster.contentIds as string[]) ?? [])
    .map(Number)
    .filter((n) => !isNaN(n) && n > 0);

  if (rawIds.length > 0) {
    const rows = await db
      .select({ title: rawContent.title, body: rawContent.body, url: rawContent.url })
      .from(rawContent)
      .where(inArray(rawContent.id, rawIds));

    if (rows.length > 0) {
      supportingContent = JSON.stringify(
        rows.map((r) => ({ title: r.title, body: (r.body ?? "").slice(0, 400), url: r.url })),
        null,
        2
      );
    }
  }

  const anglesStr =
    Array.isArray(cluster.recommendedAngles) && cluster.recommendedAngles.length > 0
      ? (cluster.recommendedAngles as string[]).join(", ")
      : "general interest";

  const createdIds: number[] = [];

  for (const platform of activePlatforms) {
    const platformId = platform["platform_id"] as string;
    try {
      const { prompt } = renderPrompt("draft_generation", {
        topic: cluster.topic,
        pattern_description: cluster.patternDescription,
        tone: cluster.tone ?? "professional",
        recommended_angles: anglesStr,
        supporting_content: supportingContent,
        platform: platformId,
      });

      const rawResponse = await callLLM(prompt);
      const postContent = rawResponse.trim().startsWith("{")
        ? extractJson(rawResponse)
        : rawResponse.trim();

      const [draft] = await db
        .insert(drafts)
        .values({
          trendClusterId: cluster.id,
          content: postContent,
          platformId,
          status: "pending_approval",
        })
        .returning({ id: drafts.id });

      await db.insert(posts).values({
        draftId: draft.id,
        platformId,
        status: "pending_approval",
      });

      createdIds.push(draft.id);
      console.log(`[drafts] Created draft ${draft.id} + post for cluster ${clusterId} / ${platformId}`);
    } catch (err) {
      console.error(`[drafts] Failed for cluster ${clusterId} / ${platformId}:`, err);
    }
  }

  return createdIds;
}
