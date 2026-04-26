import { config } from "../configManager";

interface PromptEntry {
  version: string;
  is_active: boolean;
  content: string;
}

export function getActivePrompt(promptType: string): { version: string; template: string } {
  const prompts = config.prompts();
  const versions = (prompts[promptType] as PromptEntry[]) ?? [];
  const active = versions.find((p) => p.is_active);
  if (!active) {
    throw new Error(
      `No active prompt for type '${promptType}'. Set is_active: true on one version in config/prompts.yaml.`
    );
  }
  return { version: active.version, template: active.content };
}

export function renderPrompt(promptType: string, vars: Record<string, unknown>): { version: string; prompt: string } {
  const { version, template } = getActivePrompt(promptType);
  const prompt = template.replace(/\{(\w+)\}/g, (_, key) => {
    const val = vars[key];
    return val !== undefined ? String(val) : `{${key}}`;
  });
  return { version, prompt };
}
