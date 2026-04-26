export interface IngestJobData {
  sourceId: string;
  sourceType: string;
  config: Record<string, unknown>;
}

export interface AnalysisJobData {
  triggeredBy: string;
}

export interface GenerationJobData {
  clusterId: number;
  analysisRunId: number;
}

export interface PublishJobData {
  postId: number;
  platformId: string;
}

export type JobData = IngestJobData | AnalysisJobData | GenerationJobData | PublishJobData;
