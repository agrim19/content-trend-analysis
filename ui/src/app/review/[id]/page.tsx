"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { ArrowLeft, Check, X, Pencil, ChevronRight } from "lucide-react";
import { api, type Post } from "@/lib/api";
import { StatusBadge, PlatformBadge } from "@/components/Badge";

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editedContent, setEditedContent] = useState("");
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getPost(Number(id))
      .then((p) => { setPost(p); setEditedContent(p.draftContent ?? ""); })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [id]);

  const handleApprove = async (withEdit = false) => {
    if (!post) return;
    setSubmitting("approve");
    try {
      await api.approvePost(post.id, "reviewer", withEdit ? editedContent : undefined);
      router.push("/queue");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
      setSubmitting(null);
    }
  };

  const handleReject = async () => {
    if (!post) return;
    const reason = prompt("Rejection reason (optional):") ?? "";
    setSubmitting("reject");
    try {
      await api.rejectPost(post.id, reason);
      router.push("/queue");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
      setSubmitting(null);
    }
  };

  if (loading) {
    return (
      <div className="p-8">
        <div className="h-5 w-32 bg-white/[0.06] rounded animate-pulse mb-8" />
        <div className="grid grid-cols-5 gap-6">
          <div className="col-span-3 space-y-4">
            <div className="h-48 bg-white/[0.04] rounded-xl animate-pulse" />
          </div>
          <div className="col-span-2 space-y-4">
            <div className="h-32 bg-white/[0.04] rounded-xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !post) return (
    <div className="p-8">
      <p className="text-red-400 text-sm">{error}</p>
    </div>
  );

  if (!post) return null;

  return (
    <div className="p-8 max-w-6xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-sm text-white/25 mb-6">
        <button onClick={() => router.push("/queue")} className="hover:text-white/50 transition-colors flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" />
          Queue
        </button>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-white/50 font-medium">Post #{post.id}</span>
      </div>

      {/* Title row */}
      <div className="flex items-center gap-3 mb-8">
        <PlatformBadge platform={post.platformId} />
        {post.trendTopic && (
          <span className="text-sm text-white/40 font-medium">{post.trendTopic}</span>
        )}
        <StatusBadge status={post.status} />
        <span className="ml-auto text-xs text-white/25">
          Created {new Date(post.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-6">
        {/* Draft content — left */}
        <div className="col-span-3">
          <div className="bg-[#111114] border border-white/[0.06] rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06]">
              <span className="text-xs font-semibold text-white/30 uppercase tracking-wide">Draft</span>
              <button
                onClick={() => setEditing(!editing)}
                className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg transition-all ${
                  editing
                    ? "bg-white/[0.06] text-white/40 hover:bg-white/[0.09]"
                    : "bg-violet-600/10 text-violet-300 hover:bg-violet-600/20 border border-violet-500/20"
                }`}
              >
                <Pencil className="w-3 h-3" />
                {editing ? "Cancel" : "Edit"}
              </button>
            </div>

            {editing ? (
              <textarea
                className="w-full text-sm text-white/80 bg-transparent p-5 min-h-[280px] focus:outline-none resize-none leading-relaxed placeholder:text-white/20"
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                autoFocus
              />
            ) : (
              <p className="text-sm text-white/60 p-5 leading-relaxed whitespace-pre-wrap min-h-[160px]">
                {post.draftContent || "(no content)"}
              </p>
            )}

            {editing && (
              <div className="flex items-center justify-between px-5 py-3 border-t border-white/[0.06] bg-white/[0.02]">
                <span className="text-xs text-white/25">{editedContent.length} characters</span>
              </div>
            )}
          </div>

          {error && (
            <p className="mt-3 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-2.5">{error}</p>
          )}

          {/* Actions */}
          <div className="flex items-center gap-3 mt-4">
            <button
              onClick={() => handleApprove(editing)}
              disabled={!!submitting}
              className="flex items-center gap-2 px-5 py-2.5 bg-violet-600 text-white text-sm font-medium rounded-lg hover:bg-violet-500 disabled:opacity-40 transition-all shadow-lg shadow-violet-900/30"
            >
              <Check className="w-4 h-4" />
              {submitting === "approve" ? "Approving…" : editing ? "Edit & Approve" : "Approve"}
            </button>
            <button
              onClick={handleReject}
              disabled={!!submitting}
              className="flex items-center gap-2 px-5 py-2.5 bg-white/[0.04] text-white/50 text-sm font-medium rounded-lg border border-white/[0.08] hover:bg-white/[0.07] hover:text-white/70 disabled:opacity-40 transition-all"
            >
              <X className="w-4 h-4" />
              {submitting === "reject" ? "Rejecting…" : "Reject"}
            </button>
          </div>
        </div>

        {/* Metadata — right */}
        <div className="col-span-2 space-y-4">
          <div className="bg-[#111114] border border-white/[0.06] rounded-xl p-5">
            <p className="text-xs font-semibold text-white/25 uppercase tracking-wide mb-4">Details</p>
            <dl className="space-y-3">
              <div className="flex items-center justify-between">
                <dt className="text-xs text-white/30">Platform</dt>
                <dd><PlatformBadge platform={post.platformId} /></dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-white/30">Status</dt>
                <dd><StatusBadge status={post.status} /></dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-white/30">Post ID</dt>
                <dd className="text-xs font-mono text-white/40">#{post.id}</dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="text-xs text-white/30 shrink-0">Created</dt>
                <dd className="text-xs text-white/40 text-right">
                  {new Date(post.createdAt).toLocaleString()}
                </dd>
              </div>
            </dl>
          </div>

          {post.trendTopic && (
            <div className="bg-[#111114] border border-white/[0.06] rounded-xl p-5">
              <p className="text-xs font-semibold text-white/25 uppercase tracking-wide mb-3">Trend Source</p>
              <p className="text-sm font-medium text-white/70 mb-1.5">{post.trendTopic}</p>
              <p className="text-xs text-white/30 leading-relaxed">
                This draft was generated from a trend cluster detected during the latest analysis run.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
