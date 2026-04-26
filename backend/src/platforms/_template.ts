/**
 * Template for adding a new publishing platform.
 *
 * Steps:
 * 1. Copy this file to platforms/myPlatform.ts
 * 2. Set platformId to a unique string matching platforms.yaml
 * 3. Implement publish(), getStatus(), validateCredentials()
 * 4. Call registerPlatform(MyPlatform) at the bottom
 * 5. Add an entry to config/platforms.yaml
 *
 * The registry auto-discovers this file on startup. No other changes needed.
 */
import { BasePlatform, ApprovedPost, PublishResult, PostStatusResult } from "./base";
import { registerPlatform } from "./registry";

class MyPlatform extends BasePlatform {
  readonly platformId = "my_platform"; // must match platforms.yaml platform_id

  async publish(post: ApprovedPost): Promise<PublishResult> {
    // const apiKey = process.env["MY_PLATFORM_API_KEY"];
    // ... make API call ...
    return {
      success: true,
      platformPostId: "remote_id_123",
      platformUrl: "https://myplatform.com/posts/123",
      status: "published",
    };
  }

  async getStatus(platformPostId: string): Promise<PostStatusResult> {
    return { platformPostId, status: "published", metrics: { views: 0, likes: 0 } };
  }

  async validateCredentials(): Promise<boolean> {
    return Boolean(process.env["MY_PLATFORM_API_KEY"]);
  }
}

// registerPlatform(MyPlatform);
