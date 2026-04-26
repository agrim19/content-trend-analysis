from pydantic import BaseModel, Field


class TrendClusterOutput(BaseModel):
    topic: str
    pattern_description: str
    tone: str = ""
    recommended_angles: list[str] = Field(default_factory=list)
    score: float = Field(ge=0.0, le=1.0)
    supporting_content_ids: list[str] = Field(default_factory=list)


class AnalysisMetadata(BaseModel):
    content_count: int
    date_range: str
    prompt_version: str


class AnalysisOutput(BaseModel):
    trend_clusters: list[TrendClusterOutput]
    overall_observations: str = ""
    analysis_metadata: AnalysisMetadata
