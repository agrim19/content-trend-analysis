import { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { db } from "../../db/database";
import { drafts, posts, trendClusters } from "../../db/schema";
import { assertValidTransition } from "../../db/schema";

async function enrichPost(post: typeof posts.$inferSelect) {
  const [draft] = await db.select().from(drafts).where(eq(drafts.id, post.draftId)).limit(1);
  let topic = "";
  if (draft) {
    const [cluster] = await db.select({ topic: trendClusters.topic }).from(trendClusters).where(eq(trendClusters.id, draft.trendClusterId)).limit(1);
    topic = cluster?.topic ?? "";
  }
  return { ...post, draftContent: draft?.content ?? "", trendTopic: topic };
}

export async function approvalRoutes(app: FastifyInstance) {
  app.get("/approval/queue", async () => {
    const rows = await db.select().from(posts).where(eq(posts.status, "pending_approval")).orderBy(posts.createdAt);
    return Promise.all(rows.map(enrichPost));
  });

  app.get<{ Params: { id: string } }>("/approval/:id", async (req, reply) => {
    const [post] = await db.select().from(posts).where(eq(posts.id, parseInt(req.params.id, 10))).limit(1);
    if (!post) return reply.status(404).send({ error: "Post not found" });
    return enrichPost(post);
  });

  app.post<{ Params: { id: string }; Body: { approved_by?: string; edited_content?: string } }>(
    "/approval/:id/approve",
    async (req, reply) => {
      const [post] = await db.select().from(posts).where(eq(posts.id, parseInt(req.params.id, 10))).limit(1);
      if (!post) return reply.status(404).send({ error: "Post not found" });

      try {
        assertValidTransition(post.status, "approved");
      } catch (err: unknown) {
        return reply.status(400).send({ error: (err as Error).message });
      }

      if (req.body.edited_content) {
        await db.update(drafts).set({ content: req.body.edited_content, updatedAt: new Date() }).where(eq(drafts.id, post.draftId));
      }

      const [updated] = await db
        .update(posts)
        .set({ status: "approved", approvedBy: req.body.approved_by ?? "reviewer", approvedAt: new Date(), updatedAt: new Date() })
        .where(eq(posts.id, post.id))
        .returning();

      return enrichPost(updated);
    }
  );

  app.post<{ Params: { id: string }; Body: { reason?: string } }>(
    "/approval/:id/reject",
    async (req, reply) => {
      const [post] = await db.select().from(posts).where(eq(posts.id, parseInt(req.params.id, 10))).limit(1);
      if (!post) return reply.status(404).send({ error: "Post not found" });

      try {
        assertValidTransition(post.status, "rejected");
      } catch (err: unknown) {
        return reply.status(400).send({ error: (err as Error).message });
      }

      const [updated] = await db
        .update(posts)
        .set({
          status: "rejected",
          publishResult: { ...(post.publishResult as object), rejection_reason: req.body.reason ?? "" },
          updatedAt: new Date(),
        })
        .where(eq(posts.id, post.id))
        .returning();

      return enrichPost(updated);
    }
  );
}
