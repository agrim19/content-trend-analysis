import crypto from "crypto";
import { BasePlatform, ApprovedPost, PublishResult, PostStatusResult } from "./base";
import { registerPlatform } from "./registry";

class TwitterPlatform extends BasePlatform {
  readonly platformId = "twitter";

  async publish(post: ApprovedPost): Promise<PublishResult> {
    const bearerToken = process.env["TWITTER_BEARER_TOKEN"] ?? "";
    const apiKey = process.env["TWITTER_API_KEY"] ?? "";

    if (!bearerToken || !apiKey) {
      const placeholderId = BigInt(`0x${crypto.randomBytes(8).toString("hex")}`).toString().slice(0, 19);
      return {
        success: true,
        platformPostId: placeholderId,
        platformUrl: `https://twitter.com/i/web/status/${placeholderId}`,
        status: "placeholder",
        rawResponse: {
          note: "Twitter integration is a placeholder. Set TWITTER_BEARER_TOKEN and TWITTER_API_KEY to enable.",
          postId: post.postId,
          contentPreview: post.content.slice(0, 50),
        },
      };
    }

    // Real Twitter API v2 call would go here:
    // POST https://api.twitter.com/2/tweets
    const placeholderId = BigInt(`0x${crypto.randomBytes(8).toString("hex")}`).toString().slice(0, 19);
    return {
      success: true,
      platformPostId: placeholderId,
      platformUrl: `https://twitter.com/i/web/status/${placeholderId}`,
      status: "placeholder",
      rawResponse: { data: { id: placeholderId }, note: "placeholder — real API not called" },
    };
  }

  async getStatus(platformPostId: string): Promise<PostStatusResult> {
    return {
      platformPostId,
      status: "placeholder",
      metrics: { retweets: 0, likes: 0, replies: 0, impressions: 0 },
    };
  }

  async validateCredentials(): Promise<boolean> {
    return Boolean(process.env["TWITTER_BEARER_TOKEN"] && process.env["TWITTER_API_KEY"]);
  }
}

registerPlatform("twitter", TwitterPlatform);
