export interface ApprovedPost {
  postId: number;
  draftId: number;
  platformId: string;
  content: string;
  approvedBy: string;
  metadata?: Record<string, unknown>;
}

export interface PublishResult {
  success: boolean;
  platformPostId?: string;
  platformUrl?: string;
  status: string;
  errorMessage?: string;
  rawResponse?: Record<string, unknown>;
}

export interface PostStatusResult {
  platformPostId: string;
  status: string;
  metrics: Record<string, unknown>;
}

export abstract class BasePlatform {
  abstract readonly platformId: string;

  constructor(public readonly config: Record<string, unknown>) {}

  abstract publish(post: ApprovedPost): Promise<PublishResult>;
  abstract getStatus(platformPostId: string): Promise<PostStatusResult>;
  abstract validateCredentials(): Promise<boolean>;
}
