import {
  pgTable,
  bigserial,
  varchar,
  text,
  boolean,
  timestamp,
  jsonb,
  integer,
  real,
  pgEnum,
  customType,
} from "drizzle-orm/pg-core";

export const postStatusEnum = pgEnum("poststatus", [
  "draft",
  "pending_approval",
  "approved",
  "published",
  "failed",
  "rejected",
]);

export const promptTypeEnum = pgEnum("prompttype", [
  "analysis",
  "draft_generation",
]);

const vector = customType<{ data: number[] | null; driverData: string | null }>({
  dataType() {
    return "vector(1536)";
  },
  toDriver(val) {
    if (val === null) return null;
    return `[${val.join(",")}]`;
  },
  fromDriver(val) {
    if (val === null) return null;
    if (typeof val === "string") {
      return val
        .replace(/^\[/, "")
        .replace(/\]$/, "")
        .split(",")
        .map(Number);
    }
    return val as number[];
  },
});

export const sources = pgTable("sources", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  sourceId: varchar("source_id", { length: 255 }).notNull().unique(),
  sourceType: varchar("source_type", { length: 100 }).notNull(),
  config: jsonb("config").notNull().default({}),
  isActive: boolean("is_active").notNull().default(true),
  lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const rawContent = pgTable("raw_content", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  sourceId: bigserial("source_id", { mode: "number" }).notNull().references(() => sources.id),
  externalId: varchar("external_id", { length: 512 }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  url: text("url"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  engagementSignals: jsonb("engagement_signals").notNull().default({}),
  embedding: vector("embedding"),
  ingestedAt: timestamp("ingested_at", { withTimezone: true }).notNull().defaultNow(),
  isAnalysed: boolean("is_analysed").notNull().default(false),
});

export const analysisRuns = pgTable("analysis_runs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  promptVersion: varchar("prompt_version", { length: 50 }).notNull(),
  inputCount: integer("input_count").notNull(),
  output: jsonb("output").notNull().default({}),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trendClusters = pgTable("trend_clusters", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  analysisRunId: bigserial("analysis_run_id", { mode: "number" }).notNull().references(() => analysisRuns.id),
  topic: text("topic").notNull(),
  patternDescription: text("pattern_description").notNull(),
  tone: varchar("tone", { length: 100 }),
  recommendedAngles: jsonb("recommended_angles").notNull().default([]),
  score: real("score").notNull(),
  contentIds: jsonb("content_ids").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const drafts = pgTable("drafts", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  trendClusterId: bigserial("trend_cluster_id", { mode: "number" }).notNull().references(() => trendClusters.id),
  content: text("content").notNull(),
  platformId: varchar("platform_id", { length: 100 }).notNull(),
  status: postStatusEnum("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const posts = pgTable("posts", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  draftId: bigserial("draft_id", { mode: "number" }).notNull().references(() => drafts.id),
  platformId: varchar("platform_id", { length: 100 }).notNull(),
  status: postStatusEnum("status").notNull().default("draft"),
  approvedBy: varchar("approved_by", { length: 255 }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishResult: jsonb("publish_result").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const promptVersions = pgTable("prompt_versions", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  promptType: promptTypeEnum("prompt_type").notNull(),
  version: varchar("version", { length: 50 }).notNull(),
  content: text("content").notNull(),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Source = typeof sources.$inferSelect;
export type NewSource = typeof sources.$inferInsert;
export type RawContent = typeof rawContent.$inferSelect;
export type NewRawContent = typeof rawContent.$inferInsert;
export type AnalysisRun = typeof analysisRuns.$inferSelect;
export type TrendCluster = typeof trendClusters.$inferSelect;
export type Draft = typeof drafts.$inferSelect;
export type Post = typeof posts.$inferSelect;
export type PostStatus = (typeof postStatusEnum.enumValues)[number];
export type PromptType = (typeof promptTypeEnum.enumValues)[number];

export const VALID_TRANSITIONS: Record<PostStatus, Set<PostStatus>> = {
  draft: new Set(["pending_approval"]),
  pending_approval: new Set(["approved", "rejected"]),
  approved: new Set(["published", "failed"]),
  published: new Set(),
  failed: new Set(["pending_approval"]),
  rejected: new Set(["pending_approval"]),
};

export function assertValidTransition(from: PostStatus, to: PostStatus): void {
  if (!VALID_TRANSITIONS[from].has(to)) {
    throw new Error(
      `Invalid status transition: ${from} -> ${to}. Allowed: ${[...VALID_TRANSITIONS[from]].join(", ") || "none"}`
    );
  }
}
