import { FastifyInstance } from "fastify";
import { eq, sql } from "drizzle-orm";
import { db } from "../../db/database";
import { rawContent, sources } from "../../db/schema";

export async function sourcesRoutes(app: FastifyInstance) {
  app.get("/sources", async () => {
    const rows = await db.select().from(sources).orderBy(sources.createdAt);
    const counts = await db
      .select({ sourceId: rawContent.sourceId, cnt: sql<number>`count(*)::int` })
      .from(rawContent)
      .groupBy(rawContent.sourceId);
    const countMap = Object.fromEntries(counts.map((c) => [c.sourceId, c.cnt]));
    return rows.map((s) => ({ ...s, contentCount: countMap[s.id] ?? 0 }));
  });

  app.post<{ Body: { source_id: string; source_type: string; config?: object; is_active?: boolean; poll_interval_seconds?: number } }>(
    "/sources",
    async (req, reply) => {
      const { source_id, source_type, config: cfg = {}, is_active = true, poll_interval_seconds = 3600 } = req.body;
      const [existing] = await db.select({ id: sources.id }).from(sources).where(eq(sources.sourceId, source_id)).limit(1);
      if (existing) return reply.status(409).send({ error: `Source '${source_id}' already exists` });

      const [row] = await db
        .insert(sources)
        .values({ sourceId: source_id, sourceType: source_type, config: { ...cfg, poll_interval_seconds }, isActive: is_active })
        .returning();
      return reply.status(201).send(row);
    }
  );

  app.get<{ Params: { source_id: string } }>("/sources/:source_id", async (req, reply) => {
    const [row] = await db.select().from(sources).where(eq(sources.sourceId, req.params.source_id)).limit(1);
    if (!row) return reply.status(404).send({ error: "Source not found" });
    const [cnt] = await db.select({ cnt: sql<number>`count(*)::int` }).from(rawContent).where(eq(rawContent.sourceId, row.id));
    return { ...row, contentCount: cnt?.cnt ?? 0 };
  });

  app.patch<{ Params: { source_id: string }; Body: { config?: object; is_active?: boolean; poll_interval_seconds?: number } }>(
    "/sources/:source_id",
    async (req, reply) => {
      const [row] = await db.select().from(sources).where(eq(sources.sourceId, req.params.source_id)).limit(1);
      if (!row) return reply.status(404).send({ error: "Source not found" });

      const update: Partial<typeof sources.$inferInsert> = {};
      if (req.body.is_active !== undefined) update.isActive = req.body.is_active;
      if (req.body.config !== undefined) update.config = req.body.config;
      if (req.body.poll_interval_seconds !== undefined) {
        update.config = { ...(row.config as object), poll_interval_seconds: req.body.poll_interval_seconds };
      }

      const [updated] = await db.update(sources).set(update).where(eq(sources.id, row.id)).returning();
      return updated;
    }
  );

  app.delete<{ Params: { source_id: string } }>("/sources/:source_id", async (req, reply) => {
    const [row] = await db.select({ id: sources.id }).from(sources).where(eq(sources.sourceId, req.params.source_id)).limit(1);
    if (!row) return reply.status(404).send({ error: "Source not found" });
    await db.delete(sources).where(eq(sources.id, row.id));
    return reply.status(204).send();
  });
}
