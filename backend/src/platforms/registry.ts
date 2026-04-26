import fs from "fs";
import path from "path";
import { BasePlatform } from "./base";

const registry = new Map<string, new (config: Record<string, unknown>) => BasePlatform>();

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
      console.warn(`[platforms] Failed to load ${file}:`, err);
    }
  }
}

export function registerPlatform(
  platformId: string,
  cls: new (config: Record<string, unknown>) => BasePlatform
) {
  registry.set(platformId, cls);
}

export function getPlatformRegistry(): Map<string, new (config: Record<string, unknown>) => BasePlatform> {
  if (registry.size === 0) autodiscover();
  return registry;
}

export function buildPlatform(platformId: string, config: Record<string, unknown>): BasePlatform {
  const reg = getPlatformRegistry();
  const Cls = reg.get(platformId);
  if (!Cls) {
    throw new Error(`Unknown platform: '${platformId}'. Available: ${[...reg.keys()].join(", ")}`);
  }
  return new Cls(config);
}
