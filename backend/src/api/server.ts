import Fastify from "fastify";
import cors from "@fastify/cors";
import { sourcesRoutes } from "./routes/sources";
import { contentRoutes } from "./routes/content";
import { analysisRoutes } from "./routes/analysis";
import { draftsRoutes } from "./routes/drafts";
import { approvalRoutes } from "./routes/approval";
import { publishingRoutes } from "./routes/publishing";
import { enqueueIngestJobs, enqueueAnalysisJob } from "../queue/worker";

export function buildServer() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });

  app.register(cors, {
    origin: (process.env.CORS_ORIGINS ?? "http://localhost:3000").split(","),
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  });

  const prefix = "/api/v1";
  app.register(sourcesRoutes, { prefix });
  app.register(contentRoutes, { prefix });
  app.register(analysisRoutes, { prefix });
  app.register(draftsRoutes, { prefix });
  app.register(approvalRoutes, { prefix });
  app.register(publishingRoutes, { prefix });

  app.get("/health", async () => ({
    status: "ok",
    timestamp: new Date().toISOString(),
  }));

  app.post(`${prefix}/admin/trigger-ingest`, async () => {
    await enqueueIngestJobs();
    return { status: "enqueued" };
  });

  app.post(`${prefix}/admin/trigger-analysis`, async () => {
    await enqueueAnalysisJob();
    return { status: "enqueued" };
  });

  return app;
}
