"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw, Download, Cpu, ArrowRight, Inbox } from "lucide-react";
import { api, type Post } from "@/lib/api";
import { StatusBadge, PlatformBadge } from "@/components/Badge";

export default function QueuePage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [triggering, setTriggering] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      setPosts(await api.approvalQueue());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const trigger = async (type: "ingest" | "analysis") => {
    setTriggering(type);
    try {
      type === "ingest" ? await api.triggerIngest() : await api.triggerAnalysis();
      setTimeout(load, 2000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setTriggering(null);
    }
  };

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-white">Approval Queue</h1>
          <p className="text-sm text-white/40 mt-1">
            {loading ? "Loading…" : `${posts.length} post${posts.length !== 1 ? "s" : ""} awaiting review`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => trigger("ingest")}
            disabled={!!triggering}
            className="flex items-center gap-1.5 px-3 py-2 text-sm text-white/50 bg-white/[0.04] border border-white/[0.08] rounded-lg hover:bg-white/[0.07] hover:text-white/70 disabled:opacity-40 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            {triggering === "ingest" ? "Ingesting…" : "Ingest"}
          </button>
          <button
            onClick={() => trigger("analysis")}
            disabled={!!triggering}
            className="flex items-center gap-1.5 px-3 py-2 text-sm text-white/50 bg-white/[0.04] border border-white/[0.08] rounded-lg hover:bg-white/[0.07] hover:text-white/70 disabled:opacity-40 transition-all"
          >
            <Cpu className="w-3.5 h-3.5" />
            {triggering === "analysis" ? "Analysing…" : "Analyse"}
          </button>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 text-sm text-violet-300 bg-violet-600/10 border border-violet-500/20 rounded-lg hover:bg-violet-600/20 disabled:opacity-40 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Empty state */}
      {!loading && posts.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
            <Inbox className="w-6 h-6 text-white/20" />
          </div>
          <p className="text-white/60 font-medium">Queue is empty</p>
          <p className="text-sm text-white/30 mt-1 mb-6">Ingest sources and run analysis to generate drafts.</p>
          <button
            onClick={() => trigger("ingest")}
            className="px-4 py-2 text-sm bg-violet-600 text-white rounded-lg hover:bg-violet-500 transition-colors shadow-lg shadow-violet-900/30"
          >
            Trigger Ingest
          </button>
        </div>
      )}

      {/* List */}
      {posts.length > 0 && (
        <div className="bg-[#111114] border border-white/[0.06] rounded-xl overflow-hidden">
          {posts.map((post, i) => (
            <Link
              key={post.id}
              href={`/review/${post.id}`}
              className={`flex items-center gap-4 px-6 py-4 hover:bg-white/[0.03] transition-colors group ${
                i < posts.length - 1 ? "border-b border-white/[0.05]" : ""
              }`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1.5">
                  <PlatformBadge platform={post.platformId} />
                  {post.trendTopic && (
                    <span className="text-xs text-white/30 bg-white/[0.04] px-2 py-0.5 rounded-md border border-white/[0.06] truncate max-w-[200px]">
                      {post.trendTopic}
                    </span>
                  )}
                  <StatusBadge status={post.status} />
                </div>
                <p className="text-sm text-white/50 truncate leading-relaxed">
                  {post.draftContent || "(no content)"}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-xs text-white/25">
                  {new Date(post.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </span>
                <ArrowRight className="w-4 h-4 text-white/15 group-hover:text-white/40 transition-colors" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
