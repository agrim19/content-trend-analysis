from pydantic import BaseModel


class GeneratedDraft(BaseModel):
    platform_id: str
    content: str
    trend_cluster_id: int
