import logging
from typing import Any

from config_manager import config

logger = logging.getLogger(__name__)


class PromptManager:
    def get_active_prompt(self, prompt_type: str) -> tuple[str, str]:
        """Return (version, template) for the active prompt of the given type."""
        prompts_config = config.prompts()
        versions: list[dict[str, Any]] = prompts_config.get(prompt_type, [])

        active = next((p for p in versions if p.get("is_active")), None)
        if active is None:
            raise ValueError(
                f"No active prompt found for type '{prompt_type}'. "
                f"Set is_active: true on one version in config/prompts.yaml."
            )
        return active["version"], active["content"]

    def render(self, prompt_type: str, **kwargs: Any) -> tuple[str, str]:
        """Return (version, rendered_prompt) with all {placeholders} filled."""
        version, template = self.get_active_prompt(prompt_type)
        rendered = template.format(**kwargs)
        return version, rendered


prompt_manager = PromptManager()
