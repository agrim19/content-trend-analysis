export interface TrendClusterOutput {
  topic: string;
  pattern_description: string;
  tone: string;
  recommended_angles: string[];
  score: number;
  supporting_content_ids: string[];
}

export interface AnalysisMetadata {
  content_count: number;
  date_range: string;
  prompt_version: string;
}

export interface AnalysisOutput {
  trend_clusters: TrendClusterOutput[];
  overall_observations: string;
  analysis_metadata: AnalysisMetadata;
}

export function parseAnalysisOutput(raw: string): AnalysisOutput {
  const json = extractJson(raw);
  const parsed = JSON.parse(json) as AnalysisOutput;
  if (!Array.isArray(parsed.trend_clusters)) throw new Error("trend_clusters missing");
  return parsed;
}

export function extractJson(text: string): string {
  text = text.trim();
  if (text.startsWith("```")) {
    const lines = text.split("\n");
    const end = lines[lines.length - 1].trim() === "```" ? lines.length - 1 : lines.length;
    text = lines.slice(1, end).join("\n");
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end !== -1) return text.slice(start, end + 1);
  return text;
}
