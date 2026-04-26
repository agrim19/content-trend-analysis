import pRetry from "p-retry";
import { config } from "./configManager";

let _anthropic: import("@anthropic-ai/sdk").default | null = null;
let _openai: import("openai").default | null = null;

function getAnthropic() {
  if (!_anthropic) {
    const Anthropic = require("@anthropic-ai/sdk").default;
    _anthropic = new Anthropic();
  }
  return _anthropic!;
}

function getOpenAI() {
  if (!_openai) {
    const OpenAI = require("openai").default;
    _openai = new OpenAI();
  }
  return _openai!;
}

export async function callLLM(prompt: string): Promise<string> {
  const llmCfg = (config.app()["llm"] as Record<string, unknown>) ?? {};
  const provider = (llmCfg["provider"] as string) ?? "anthropic";
  const model = (llmCfg["model"] as string) ?? "claude-sonnet-4-20250514";
  const maxTokens = (llmCfg["max_tokens"] as number) ?? 4096;
  const temperature = (llmCfg["temperature"] as number) ?? 0.3;

  return pRetry(
    async () => {
      if (provider === "anthropic") {
        const client = getAnthropic();
        const msg = await client.messages.create({
          model,
          max_tokens: maxTokens,
          temperature,
          messages: [{ role: "user", content: prompt }],
        });
        return (msg.content[0] as { text: string }).text;
      }

      if (provider === "openai") {
        const client = getOpenAI();
        const resp = await client.chat.completions.create({
          model,
          max_tokens: maxTokens,
          temperature,
          messages: [{ role: "user", content: prompt }],
        });
        return resp.choices[0].message.content ?? "";
      }

      throw new Error(
        `Unknown LLM provider: '${provider}'. Set llm.provider to 'anthropic' or 'openai' in config/app.yaml.`
      );
    },
    {
      retries: 3,
      minTimeout: 1000,
      factor: 2,
      onFailedAttempt: (err) =>
        console.warn(`[llm] Attempt ${err.attemptNumber} failed: ${err.message}`),
    }
  );
}

function l2normalize(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  if (norm === 0) return v;
  return v.map((x) => x / norm);
}

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const embCfg = (config.app()["embeddings"] as Record<string, unknown>) ?? {};
  const provider = (embCfg["provider"] as string) ?? "openai";
  const model = (embCfg["model"] as string) ?? "text-embedding-3-small";

  if (provider === "openai") {
    try {
      const client = getOpenAI();
      const resp = await client.embeddings.create({ input: text.slice(0, 8000), model });
      return l2normalize(resp.data[0].embedding);
    } catch (err) {
      console.warn("[embeddings] Generation failed:", err);
      return null;
    }
  }
  return null;
}

export async function isArticleRelevant(title: string, body: string): Promise<boolean> {
  const ingestionCfg = (config.app()["ingestion"] as Record<string, unknown>) ?? {};
  const relevanceCfg = (ingestionCfg["relevance_check"] as Record<string, unknown>) ?? {};

  if (relevanceCfg["enabled"] === false) return true;

  const domain = (relevanceCfg["domain"] as string) ?? "finance and wealth management";

  const prompt = `You are a content relevance filter for a ${domain} content platform.

Article title: ${title}
Article excerpt: ${body.slice(0, 400)}

Is this article relevant to ${domain}? Reply with a single word: yes or no.`;

  try {
    const response = await callLLM(prompt);
    return response.trim().toLowerCase().startsWith("yes");
  } catch (err) {
    console.warn(`[relevance] Check failed for "${title}", defaulting to relevant:`, err);
    return true;
  }
}
