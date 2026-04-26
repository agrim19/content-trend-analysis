import { FastifyInstance } from "fastify";
import { desc, eq, gte } from "drizzle-orm";
import { db } from "../../db/database";
import { analysisRuns, trendClusters } from "../../db/schema";

export async function analysisRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { limit?: string } }>("/analysis/runs", async (req) => {
    const limit = Math.min(parseInt(req.query.limit ?? "20", 10), 100);
    const runs = await db.select().from(analysisRuns).orderBy(desc(analysisRuns.ranAt)).limit(limit);
    const result = [];
    for (const run of runs) {
      const clusters = await db.select().from(trendClusters).where(eq(trendClusters.analysisRunId, run.id));
      result.push({ ...run, clusters });
    }
    return result;
  });

  app.get<{ Params: { run_id: string } }>("/analysis/runs/:run_id", async (req, reply) => {
    const [run] = await db.select().from(analysisRuns).where(eq(analysisRuns.id, parseInt(req.params.run_id, 10))).limit(1);
    if (!run) return reply.status(404).send({ error: "Analysis run not found" });
    const clusters = await db.select().from(trendClusters).where(eq(trendClusters.analysisRunId, run.id));
    return { ...run, clusters };
  });

  app.get<{ Querystring: { min_score?: string; limit?: string } }>("/analysis/clusters", async (req) => {
    const minScore = parseFloat(req.query.min_score ?? "0");
    const limit = Math.min(parseInt(req.query.limit ?? "50", 10), 200);
    return db
      .select()
      .from(trendClusters)
      .where(gte(trendClusters.score, minScore))
      .orderBy(desc(trendClusters.score))
      .limit(limit);
  });
}
