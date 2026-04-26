import { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/database";
import { rawContent, sources } from "../../db/schema";

export async function contentRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { source_id?: string; is_analysed?: string; limit?: string; offset?: string } }>(
    "/content",
    async (req, reply) => {
      const limit = Math.min(parseInt(req.query.limit ?? "50", 10), 200);
      const offset = parseInt(req.query.offset ?? "0", 10);

      const conditions = [];

      if (req.query.source_id) {
        const [src] = await db.select({ id: sources.id }).from(sources).where(eq(sources.sourceId, req.query.source_id)).limit(1);
        if (!src) return reply.status(404).send({ error: `Source '${req.query.source_id}' not found` });
        conditions.push(eq(rawContent.sourceId, src.id));
      }

      if (req.query.is_analysed !== undefined) {
        conditions.push(eq(rawContent.isAnalysed, req.query.is_analysed === "true"));
      }

      const rows = await db
        .select()
        .from(rawContent)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(rawContent.ingestedAt))
        .limit(limit)
        .offset(offset);

      return rows.map((r) => ({ ...r, embedding: undefined }));
    }
  );

  app.get<{ Params: { id: string } }>("/content/:id", async (req, reply) => {
    const [row] = await db.select().from(rawContent).where(eq(rawContent.id, parseInt(req.params.id, 10))).limit(1);
    if (!row) return reply.status(404).send({ error: "Content not found" });
    return { ...row, embedding: undefined };
  });
}
