"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Radio, Rss, Globe, Clock, Database } from "lucide-react";
import { api, type Source } from "@/lib/api";

function SourceTypeIcon({ type }: { type: string }) {
  if (type === "rss_generic") return <Rss className="w-4 h-4" />;
  if (type === "scraper_generic") return <Globe className="w-4 h-4" />;
  return <Radio className="w-4 h-4" />;
}

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-40 ${
        checked ? "bg-emerald-500" : "bg-white/10"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export default function SourcesPage() {
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      setSources(await api.listSources());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggle = async (source: Source) => {
    setToggling(source.sourceId);
    try {
      const updated = await api.toggleSource(source.sourceId, !source.isActive);
      setSources((prev) => prev.map((s) => (s.sourceId === source.sourceId ? updated : s)));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setToggling(null);
    }
  };

  const activeCount = sources.filter((s) => s.isActive).length;
  const totalItems = sources.reduce((sum, s) => sum + (s.contentCount ?? 0), 0);

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-white">Sources</h1>
          <p className="text-sm text-white/40 mt-1">
            {loading ? "Loading…" : `${activeCount} of ${sources.length} active`}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 text-sm text-violet-300 bg-violet-600/10 border border-violet-500/20 rounded-lg hover:bg-violet-600/20 disabled:opacity-40 transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Stats */}
      {!loading && sources.length > 0 && (
        <div className="grid grid-cols-3 gap-4 mb-8">
          {[
            { label: "Total Sources", value: sources.length, color: "text-white" },
            { label: "Active", value: activeCount, color: "text-emerald-400" },
            { label: "Items Ingested", value: totalItems.toLocaleString(), color: "text-white" },
          ].map(({ label, value, color }) => (
            <div key={label} className="bg-[#111114] border border-white/[0.06] rounded-xl p-4">
              <p className="text-xs font-semibold text-white/25 uppercase tracking-wide mb-1">{label}</p>
              <p className={`text-2xl font-semibold ${color}`}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="mb-6 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-[#111114] border border-white/[0.06] rounded-xl p-5 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/[0.04]" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-40 bg-white/[0.04] rounded" />
                  <div className="h-3 w-64 bg-white/[0.04] rounded" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && sources.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
            <Radio className="w-6 h-6 text-white/20" />
          </div>
          <p className="text-white/60 font-medium">No sources configured</p>
          <p className="text-sm text-white/30 mt-1">Add entries to config/sources.yaml and restart the backend.</p>
        </div>
      )}

      {/* Table */}
      {!loading && sources.length > 0 && (
        <div className="bg-[#111114] border border-white/[0.06] rounded-xl overflow-hidden">
          <div className="grid grid-cols-12 px-6 py-3 border-b border-white/[0.06] bg-white/[0.02]">
            <span className="col-span-4 text-xs font-semibold text-white/25 uppercase tracking-wide">Source</span>
            <span className="col-span-2 text-xs font-semibold text-white/25 uppercase tracking-wide">Type</span>
            <span className="col-span-2 text-xs font-semibold text-white/25 uppercase tracking-wide">Items</span>
            <span className="col-span-3 text-xs font-semibold text-white/25 uppercase tracking-wide">Last Polled</span>
            <span className="col-span-1 text-xs font-semibold text-white/25 uppercase tracking-wide text-right">Active</span>
          </div>

          {sources.map((source, i) => (
            <div
              key={source.sourceId}
              className={`grid grid-cols-12 px-6 py-4 items-center hover:bg-white/[0.02] transition-colors ${
                i < sources.length - 1 ? "border-b border-white/[0.05]" : ""
              }`}
            >
              <div className="col-span-4 flex items-center gap-3 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  source.isActive ? "bg-violet-600/10 text-violet-400" : "bg-white/[0.04] text-white/20"
                }`}>
                  <SourceTypeIcon type={source.sourceType} />
                </div>
                <p className="text-sm font-medium text-white/70 truncate">{source.sourceId}</p>
              </div>

              <div className="col-span-2">
                <span className="text-xs font-mono text-white/30 bg-white/[0.04] px-2 py-0.5 rounded border border-white/[0.06]">
                  {source.sourceType}
                </span>
              </div>

              <div className="col-span-2 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-white/15" />
                <span className="text-sm text-white/40">{(source.contentCount ?? 0).toLocaleString()}</span>
              </div>

              <div className="col-span-3 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-white/15 shrink-0" />
                <span className="text-xs text-white/30">
                  {source.lastPolledAt
                    ? new Date(source.lastPolledAt).toLocaleString("en-US", {
                        month: "short", day: "numeric",
                        hour: "2-digit", minute: "2-digit",
                      })
                    : "Never"}
                </span>
              </div>

              <div className="col-span-1 flex justify-end">
                <Toggle
                  checked={source.isActive}
                  onChange={() => toggle(source)}
                  disabled={toggling === source.sourceId}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
