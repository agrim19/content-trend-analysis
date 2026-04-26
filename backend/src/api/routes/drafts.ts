import { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/database";
import { drafts } from "../../db/schema";
import type { PostStatus } from "../../db/schema";

export async function draftsRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { status?: string; platform_id?: string; limit?: string } }>(
    "/drafts",
    async (req) => {
      const limit = Math.min(parseInt(req.query.limit ?? "50", 10), 200);
      const conditions = [];
      if (req.query.status) conditions.push(eq(drafts.status, req.query.status as PostStatus));
      if (req.query.platform_id) conditions.push(eq(drafts.platformId, req.query.platform_id));
      return db
        .select()
        .from(drafts)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(drafts.createdAt))
        .limit(limit);
    }
  );

  app.get<{ Params: { id: string } }>("/drafts/:id", async (req, reply) => {
    const [row] = await db.select().from(drafts).where(eq(drafts.id, parseInt(req.params.id, 10))).limit(1);
    if (!row) return reply.status(404).send({ error: "Draft not found" });
    return row;
  });

  app.patch<{ Params: { id: string }; Body: { content: string } }>("/drafts/:id", async (req, reply) => {
    const [row] = await db.select().from(drafts).where(eq(drafts.id, parseInt(req.params.id, 10))).limit(1);
    if (!row) return reply.status(404).send({ error: "Draft not found" });
    if (row.status !== "draft" && row.status !== "pending_approval") {
      return reply.status(400).send({ error: `Cannot edit draft with status '${row.status}'` });
    }
    const [updated] = await db
      .update(drafts)
      .set({ content: req.body.content, updatedAt: new Date() })
      .where(eq(drafts.id, row.id))
      .returning();
    return updated;
  });
}
