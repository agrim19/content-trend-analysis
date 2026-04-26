const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { ...(options?.body ? { "Content-Type": "application/json" } : {}), ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json() as Promise<T>;
}

export type PostStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "published"
  | "failed"
  | "rejected";

export interface Post {
  id: number;
  draftId: number;
  platformId: string;
  status: PostStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  publishResult: Record<string, unknown>;
  createdAt: string;
  draftContent?: string;
  trendTopic?: string;
}

export interface Source {
  id: number;
  sourceId: string;
  sourceType: string;
  config: Record<string, unknown>;
  isActive: boolean;
  lastPolledAt: string | null;
  createdAt: string;
  contentCount: number;
}

export const api = {
  approvalQueue: () => request<Post[]>("/api/v1/approval/queue"),
  getPost: (id: number) => request<Post>(`/api/v1/approval/${id}`),
  approvePost: (id: number, approvedBy: string, editedContent?: string) =>
    request<Post>(`/api/v1/approval/${id}/approve`, {
      method: "POST",
      body: JSON.stringify({ approved_by: approvedBy, edited_content: editedContent }),
    }),
  rejectPost: (id: number, reason: string) =>
    request<Post>(`/api/v1/approval/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  publishPost: (id: number) =>
    request<Post>(`/api/v1/publishing/${id}/publish`, { method: "POST" }),
  listPublished: () => request<Post[]>("/api/v1/publishing"),
  listSources: () => request<Source[]>("/api/v1/sources"),
  toggleSource: (sourceId: string, isActive: boolean) =>
    request<Source>(`/api/v1/sources/${sourceId}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    }),
  triggerIngest: () =>
    request("/api/v1/admin/trigger-ingest", { method: "POST" }),
  triggerAnalysis: () =>
    request("/api/v1/admin/trigger-analysis", { method: "POST" }),
};
