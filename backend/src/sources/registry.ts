import fs from "fs";
import path from "path";
import { BaseSource } from "./base";

const registry = new Map<string, new (sourceId: string, config: Record<string, unknown>) => BaseSource>();

function autodiscover() {
  const dir = __dirname;
  const excludes = new Set(["base.ts", "registry.ts", "base.js", "registry.js"]);
  const files = fs.readdirSync(dir).filter(
    (f) => (f.endsWith(".ts") || f.endsWith(".js")) && !f.startsWith("_") && !excludes.has(f)
  );
  for (const file of files) {
    try {
      require(path.join(dir, file));
    } catch (err) {
      console.warn(`[sources] Failed to load ${file}:`, err);
    }
  }
}

export function registerSource(
  sourceType: string,
  cls: new (sourceId: string, config: Record<string, unknown>) => BaseSource
) {
  registry.set(sourceType, cls);
}

export function getSourceRegistry(): Map<string, new (sourceId: string, config: Record<string, unknown>) => BaseSource> {
  if (registry.size === 0) {
    autodiscover();
  }
  return registry;
}

export function buildSource(
  sourceType: string,
  sourceId: string,
  config: Record<string, unknown>
): BaseSource {
  const reg = getSourceRegistry();
  const Cls = reg.get(sourceType);
  if (!Cls) {
    throw new Error(`Unknown source type: '${sourceType}'. Available: ${[...reg.keys()].join(", ")}`);
  }
  return new Cls(sourceId, config);
}
