from pydantic import BaseModel


class IngestJob(BaseModel):
    source_id: str
    source_type: str
    config: dict


class AnalysisJob(BaseModel):
    triggered_by: str = "schedule"


class GenerationJob(BaseModel):
    cluster_id: int
    analysis_run_id: int


class PublishJob(BaseModel):
    post_id: int
    platform_id: str
