export interface FetchedContent {
  externalId: string;
  title: string;
  body: string;
  url?: string;
  publishedAt?: Date;
  engagementSignals: Record<string, unknown>;
}

export abstract class BaseSource {
  abstract readonly sourceType: string;

  constructor(
    public readonly sourceId: string,
    public readonly config: Record<string, unknown>
  ) {}

  // since: only return articles published after this date (undefined = all)
  abstract fetch(since?: Date): Promise<FetchedContent[]>;
  abstract validateConfig(): Promise<boolean>;
}
