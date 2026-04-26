import crypto from "crypto";
import Parser from "rss-parser";
import { BaseSource, FetchedContent } from "./base";
import { registerSource } from "./registry";

const parser = new Parser({ timeout: 30000 });

class RssGenericSource extends BaseSource {
  readonly sourceType = "rss_generic";

  async fetch(since?: Date): Promise<FetchedContent[]> {
    const url = this.config["url"] as string;
    const maxItems = (this.config["max_items"] as number) ?? 20;

    const feed = await parser.parseURL(url);
    const items = (feed.items ?? []).slice(0, maxItems);

    return items
      .filter((item) => {
        if (!since) return true;
        const publishedAt = item.isoDate ? new Date(item.isoDate) : null;
        return publishedAt ? publishedAt > since : true;
      })
      .map((item) => {
        const guid = item.guid ?? item.link ?? item.title ?? "";
        const externalId = crypto
          .createHash("sha256")
          .update(`${this.sourceId}:${guid}`)
          .digest("hex")
          .slice(0, 64);

        return {
          externalId,
          title: (item.title ?? "").trim(),
          body: (item.contentSnippet ?? item.content ?? item.summary ?? "").trim(),
          url: item.link ?? undefined,
          publishedAt: item.isoDate ? new Date(item.isoDate) : undefined,
          engagementSignals: {},
        };
      });
  }

  async validateConfig(): Promise<boolean> {
    const url = this.config["url"];
    if (!url) return false;
    try {
      await parser.parseURL(url as string);
      return true;
    } catch {
      return false;
    }
  }
}

registerSource("rss_generic", RssGenericSource);
