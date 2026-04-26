import crypto from "crypto";
import { BasePlatform, ApprovedPost, PublishResult, PostStatusResult } from "./base";
import { registerPlatform } from "./registry";

class LinkedInPlatform extends BasePlatform {
  readonly platformId = "linkedin";

  async publish(post: ApprovedPost): Promise<PublishResult> {
    const accessToken = process.env["LINKEDIN_ACCESS_TOKEN"] ?? "";
    const personUrn = process.env["LINKEDIN_PERSON_URN"] ?? "";

    if (!accessToken || !personUrn) {
      const placeholderId = `placeholder_li_${crypto.randomBytes(6).toString("hex")}`;
      return {
        success: true,
        platformPostId: placeholderId,
        platformUrl: `https://www.linkedin.com/feed/update/${placeholderId}`,
        status: "placeholder",
        rawResponse: {
          note: "LinkedIn integration is a placeholder. Set LINKEDIN_ACCESS_TOKEN and LINKEDIN_PERSON_URN to enable.",
          postId: post.postId,
          contentPreview: post.content.slice(0, 100),
        },
      };
    }

    // Real LinkedIn API v2 call would go here:
    // POST https://api.linkedin.com/v2/ugcPosts
    const placeholderId = `urn:li:share:${crypto.randomBytes(9).toString("hex")}`;
    return {
      success: true,
      platformPostId: placeholderId,
      platformUrl: `https://www.linkedin.com/feed/update/${placeholderId}`,
      status: "placeholder",
      rawResponse: { id: placeholderId, note: "placeholder — real API not called" },
    };
  }

  async getStatus(platformPostId: string): Promise<PostStatusResult> {
    return {
      platformPostId,
      status: "placeholder",
      metrics: { impressions: 0, clicks: 0, likes: 0, comments: 0 },
    };
  }

  async validateCredentials(): Promise<boolean> {
    return Boolean(process.env["LINKEDIN_ACCESS_TOKEN"] && process.env["LINKEDIN_PERSON_URN"]);
  }
}

registerPlatform("linkedin", LinkedInPlatform);
