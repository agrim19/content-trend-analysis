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
  const timeout = ((llmCfg["timeout_seconds"] as number) ?? 60) * 1000;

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

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const embCfg = (config.app()["embeddings"] as Record<string, unknown>) ?? {};
  const provider = (embCfg["provider"] as string) ?? "openai";
  const model = (embCfg["model"] as string) ?? "text-embedding-3-small";

  if (provider === "openai") {
    try {
      const client = getOpenAI();
      const resp = await client.embeddings.create({ input: text.slice(0, 8000), model });
      return resp.data[0].embedding;
    } catch (err) {
      console.warn("[embeddings] Generation failed:", err);
      return null;
    }
  }
  return null;
}
