/**
 * Template for adding a new content source.
 *
 * Steps:
 * 1. Copy this file to sources/mySource.ts
 * 2. Set sourceType to a unique string matching sources.yaml
 * 3. Implement fetch() — return FetchedContent[]
 * 4. Implement validateConfig() — return true if reachable
 * 5. Call registerSource(MyCustomSource) at the bottom
 * 6. Add an entry to config/sources.yaml
 *
 * The registry auto-discovers this file on startup. No other changes needed.
 */
import { BaseSource, FetchedContent } from "./base";
import { registerSource } from "./registry";

class MyCustomSource extends BaseSource {
  readonly sourceType = "my_custom"; // must match sources.yaml source_type

  async fetch(): Promise<FetchedContent[]> {
    // const apiKey = this.config["api_key"] as string;
    // const items = await myApiClient.getPosts(apiKey);
    // return items.map(item => ({
    //   externalId: `${this.sourceId}:${item.id}`,
    //   title: item.title,
    //   body: item.body,
    //   url: item.url,
    //   publishedAt: new Date(item.createdAt),
    //   engagementSignals: { likes: item.likes },
    // }));
    throw new Error("Not implemented");
  }

  async validateConfig(): Promise<boolean> {
    return Boolean(this.config["api_key"]);
  }
}

// registerSource(MyCustomSource);
