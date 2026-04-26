import "dotenv/config";
import cron from "node-cron";
import { config } from "./configManager";
import { db } from "./db/database";
import { sources } from "./db/schema";
import { eq } from "drizzle-orm";
import { buildServer } from "./api/server";
import { startWorkers, enqueueIngestJobs, enqueueAnalysisJob } from "./queue/worker";
import { getSourceRegistry } from "./sources/registry";
import { getPlatformRegistry } from "./platforms/registry";

async function syncSourcesToDb() {
  const sourcesConfig = config.sources();
  for (const src of sourcesConfig) {
    const sourceId = src["source_id"] as string;
    const [existing] = await db.select({ id: sources.id }).from(sources).where(eq(sources.sourceId, sourceId)).limit(1);
    if (!existing) {
      await db.insert(sources).values({
        sourceId,
        sourceType: src["source_type"] as string,
        config: (src["config"] as Record<string, unknown>) ?? {},
        isActive: (src["is_active"] as boolean) ?? true,
      });
      console.log(`[startup] Registered source: ${sourceId}`);
    } else {
      await db.update(sources).set({
        isActive: (src["is_active"] as boolean) ?? true,
        config: (src["config"] as Record<string, unknown>) ?? {},
      }).where(eq(sources.id, existing.id));
    }
  }
}

async function main() {
  config.load();
  config.watch();
  console.log("[startup] Config loaded");

  getSourceRegistry();
  getPlatformRegistry();
  console.log("[startup] Registries initialized");

  await syncSourcesToDb();

  startWorkers();

  const scheduling = (config.app()["scheduling"] as Record<string, unknown>) ?? {};
  if (scheduling["enabled"] !== false) {
    const analysisHours = (scheduling["analysis_interval_hours"] as number) ?? 6;
    cron.schedule(`0 */${analysisHours} * * *`, async () => {
      try { await enqueueAnalysisJob(); } catch (err) { console.error("[cron] analysis:", err); }
    });
    cron.schedule("*/30 * * * *", async () => {
      try { await enqueueIngestJobs(); } catch (err) { console.error("[cron] ingest:", err); }
    });
    console.log(`[startup] Scheduler started (analysis every ${analysisHours}h, ingest every 30m)`);
  }

  const server = buildServer();
  const port = parseInt(process.env.PORT ?? "8000", 10);
  const host = process.env.HOST ?? "0.0.0.0";

  await server.listen({ port, host });
  console.log(`[startup] Server listening on ${host}:${port}`);
}

main().catch((err) => {
  console.error("[startup] Fatal:", err);
  process.exit(1);
});
