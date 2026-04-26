import type { PostStatus } from "@/lib/api";

const STATUS_STYLES: Record<string, string> = {
  pending_approval: "bg-amber-400/10 text-amber-300 border-amber-400/20",
  approved:         "bg-blue-400/10 text-blue-300 border-blue-400/20",
  published:        "bg-emerald-400/10 text-emerald-300 border-emerald-400/20",
  failed:           "bg-red-400/10 text-red-400 border-red-400/20",
  rejected:         "bg-white/5 text-white/30 border-white/10",
  draft:            "bg-white/5 text-white/30 border-white/10",
};

const STATUS_LABELS: Record<string, string> = {
  pending_approval: "Pending",
  approved:         "Approved",
  published:        "Published",
  failed:           "Failed",
  rejected:         "Rejected",
  draft:            "Draft",
};

const PLATFORM_STYLES: Record<string, string> = {
  linkedin: "bg-[#0A66C2]/15 text-[#60a5fa] border-[#0A66C2]/25",
  twitter:  "bg-white/5 text-white/50 border-white/10",
};

export function StatusBadge({ status }: { status: PostStatus }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${STATUS_STYLES[status] ?? STATUS_STYLES.draft}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function PlatformBadge({ platform }: { platform: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${PLATFORM_STYLES[platform] ?? "bg-white/5 text-white/40 border-white/10"}`}>
      {platform === "linkedin" ? "LinkedIn" : platform === "twitter" ? "X / Twitter" : platform}
    </span>
  );
}
