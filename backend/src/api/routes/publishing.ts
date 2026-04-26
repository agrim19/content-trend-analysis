import { FastifyInstance } from "fastify";
import { desc, inArray, eq } from "drizzle-orm";
import { db } from "../../db/database";
import { posts } from "../../db/schema";
import { publishQueue } from "../../queue/worker";

export async function publishingRoutes(app: FastifyInstance) {
  app.post<{ Params: { id: string } }>("/publishing/:id/publish", async (req, reply) => {
    const [post] = await db.select().from(posts).where(eq(posts.id, parseInt(req.params.id, 10))).limit(1);
    if (!post) return reply.status(404).send({ error: "Post not found" });
    if (post.status !== "approved") {
      return reply.status(400).send({ error: `Post must be 'approved' to publish (current: ${post.status})` });
    }
    await publishQueue.add("publish", { postId: post.id, platformId: post.platformId });
    return post;
  });

  app.get<{ Querystring: { status?: string; limit?: string } }>("/publishing", async (req) => {
    const limit = Math.min(parseInt(req.query.limit ?? "50", 10), 200);
    const statuses = req.query.status
      ? [req.query.status]
      : ["approved", "published", "failed"];
    return db
      .select()
      .from(posts)
      .where(inArray(posts.status, statuses as ("approved" | "published" | "failed")[]))
      .orderBy(desc(posts.updatedAt))
      .limit(limit);
  });

  app.get<{ Params: { id: string } }>("/publishing/:id", async (req, reply) => {
    const [post] = await db.select().from(posts).where(eq(posts.id, parseInt(req.params.id, 10))).limit(1);
    if (!post) return reply.status(404).send({ error: "Post not found" });
    return post;
  });
}
