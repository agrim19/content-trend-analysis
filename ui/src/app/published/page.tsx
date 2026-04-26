"use client";

import { useEffect, useState } from "react";
import { ExternalLink, CheckCircle2 } from "lucide-react";
import { api, type Post } from "@/lib/api";
import { StatusBadge, PlatformBadge } from "@/components/Badge";

export default function PublishedPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listPublished()
      .then(setPosts)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-white">Published</h1>
        <p className="text-sm text-white/40 mt-1">
          {loading ? "Loading…" : `${posts.length} post${posts.length !== 1 ? "s" : ""}`}
        </p>
      </div>

      {error && (
        <div className="mb-6 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
          {error}
        </div>
      )}

      {!loading && posts.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
            <CheckCircle2 className="w-6 h-6 text-white/20" />
          </div>
          <p className="text-white/60 font-medium">Nothing published yet</p>
          <p className="text-sm text-white/30 mt-1">Approved posts will appear here once sent.</p>
        </div>
      )}

      {posts.length > 0 && (
        <div className="bg-[#111114] border border-white/[0.06] rounded-xl overflow-hidden">
          {/* Table header */}
          <div className="grid grid-cols-12 px-6 py-3 border-b border-white/[0.06] bg-white/[0.02]">
            <span className="col-span-2 text-xs font-semibold text-white/25 uppercase tracking-wide">Platform</span>
            <span className="col-span-4 text-xs font-semibold text-white/25 uppercase tracking-wide">Content</span>
            <span className="col-span-2 text-xs font-semibold text-white/25 uppercase tracking-wide">Status</span>
            <span className="col-span-2 text-xs font-semibold text-white/25 uppercase tracking-wide">Approved by</span>
            <span className="col-span-2 text-xs font-semibold text-white/25 uppercase tracking-wide">Date</span>
          </div>

          {posts.map((post, i) => (
            <div
              key={post.id}
              className={`grid grid-cols-12 px-6 py-4 items-center hover:bg-white/[0.02] transition-colors ${
                i < posts.length - 1 ? "border-b border-white/[0.05]" : ""
              }`}
            >
              <div className="col-span-2">
                <PlatformBadge platform={post.platformId} />
              </div>
              <div className="col-span-4 pr-4">
                <p className="text-sm text-white/50 truncate">
                  {post.draftContent || "—"}
                </p>
                {post.publishResult?.platformUrl && (
                  <a
                    href={post.publishResult.platformUrl as string}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300 transition-colors mt-0.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                    View post
                  </a>
                )}
              </div>
              <div className="col-span-2">
                <StatusBadge status={post.status} />
                {post.publishResult?.errorMessage && (
                  <p className="text-xs text-red-400 mt-1 truncate">
                    {post.publishResult.errorMessage as string}
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <span className="text-sm text-white/40">{post.approvedBy ?? "—"}</span>
              </div>
              <div className="col-span-2">
                <span className="text-xs text-white/25">
                  {post.publishedAt
                    ? new Date(post.publishedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                    : post.approvedAt
                    ? new Date(post.approvedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                    : "—"}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
