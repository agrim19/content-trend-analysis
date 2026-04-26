import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import chokidar from "chokidar";

const CONFIG_DIR = path.resolve(__dirname, "../../config");

type AnyDict = Record<string, unknown>;

function expandEnvVars(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(/\$\{(\w+)\}/g, (_, k) => process.env[k] ?? `\${${k}}`);
  }
  if (Array.isArray(value)) return value.map(expandEnvVars);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as AnyDict).map(([k, v]) => [k, expandEnvVars(v)])
    );
  }
  return value;
}

function loadFile(filename: string): AnyDict {
  const content = fs.readFileSync(path.join(CONFIG_DIR, filename), "utf8");
  return (expandEnvVars(yaml.load(content)) as AnyDict) ?? {};
}

class ConfigManager {
  private data: Record<string, AnyDict> = {};
  private watcher?: ReturnType<typeof chokidar.watch>;

  load(): void {
    this.data = {
      app: loadFile("app.yaml"),
      sources: loadFile("sources.yaml"),
      prompts: loadFile("prompts.yaml"),
      platforms: loadFile("platforms.yaml"),
    };
  }

  reload(): void {
    try {
      this.load();
      console.log("[config] Hot-reloaded");
    } catch (err) {
      console.error("[config] Reload failed:", err);
    }
  }

  watch(): void {
    this.watcher = chokidar
      .watch(CONFIG_DIR, { ignoreInitial: true })
      .on("change", () => this.reload());
  }

  stopWatch(): void {
    this.watcher?.close();
  }

  get<T = unknown>(...keys: string[]): T | undefined {
    let node: unknown = this.data;
    for (const key of keys) {
      if (node === null || typeof node !== "object") return undefined;
      node = (node as AnyDict)[key];
    }
    return node as T;
  }

  app(): AnyDict {
    return (this.data.app as AnyDict) ?? {};
  }

  sources(): AnyDict[] {
    return ((this.data.sources?.["sources"] as AnyDict[]) ?? []);
  }

  platforms(): AnyDict[] {
    return ((this.data.platforms?.["platforms"] as AnyDict[]) ?? []);
  }

  prompts(): AnyDict {
    return ((this.data.prompts?.["prompts"] as AnyDict) ?? {});
  }
}

export const config = new ConfigManager();
