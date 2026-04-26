import crypto from "crypto";
import { URL } from "url";
import * as cheerio from "cheerio";
import { BaseSource, FetchedContent } from "./base";
import { registerSource } from "./registry";

class ScraperGenericSource extends BaseSource {
  readonly sourceType = "scraper_generic";

  // Scrapers don't have reliable publish dates — dedup via externalId instead
  async fetch(_since?: Date): Promise<FetchedContent[]> {
    const url = this.config["url"] as string;
    const contentSelector = (this.config["content_selector"] as string) ?? "article";
    const titleSelector = (this.config["title_selector"] as string) ?? "h1, h2";
    const bodySelector = (this.config["body_selector"] as string) ?? "p";
    const maxItems = (this.config["max_items"] as number) ?? 10;

    const resp = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 ContentBot/1.0" },
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${url}`);
    const html = await resp.text();

    const $ = cheerio.load(html);
    const parsed = new URL(url);
    const base = `${parsed.protocol}//${parsed.host}`;

    const items: FetchedContent[] = [];
    $(contentSelector)
      .slice(0, maxItems)
      .each((_, el) => {
        const title = $(el).find(titleSelector).first().text().trim();
        const body = $(el)
          .find(bodySelector)
          .map((__, p) => $(p).text().trim())
          .get()
          .filter(Boolean)
          .join(" ");

        if (!title && !body) return;

        const href = $(el).find("a[href]").first().attr("href");
        const itemUrl = href ? new URL(href, base).href : undefined;

        const rawId = `${this.sourceId}:${itemUrl ?? title}`;
        const externalId = crypto.createHash("sha256").update(rawId).digest("hex").slice(0, 64);

        items.push({
          externalId,
          title: title || "(untitled)",
          body: body || title,
          url: itemUrl,
          engagementSignals: {},
        });
      });

    return items;
  }

  async validateConfig(): Promise<boolean> {
    const url = this.config["url"];
    if (!url) return false;
    try {
      const resp = await fetch(url as string, { method: "HEAD", signal: AbortSignal.timeout(10000) });
      return resp.status < 500;
    } catch {
      return false;
    }
  }
}

registerSource("scraper_generic", ScraperGenericSource);
