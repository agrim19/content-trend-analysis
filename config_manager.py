import asyncio
import logging
import os
import re
from pathlib import Path
from typing import Any

import yaml

logger = logging.getLogger(__name__)

_CONFIG_DIR = Path(__file__).parent / "config"
_cache: dict[str, Any] = {}
_watchers: list[asyncio.Task] = []


def _expand_env_vars(value: Any) -> Any:
    """Recursively expand ${VAR} placeholders in string values."""
    if isinstance(value, str):
        return re.sub(r"\$\{(\w+)\}", lambda m: os.environ.get(m.group(1), m.group(0)), value)
    if isinstance(value, dict):
        return {k: _expand_env_vars(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_expand_env_vars(item) for item in value]
    return value


def _load_file(filename: str) -> dict[str, Any]:
    path = _CONFIG_DIR / filename
    with path.open() as f:
        raw = yaml.safe_load(f) or {}
    return _expand_env_vars(raw)


class ConfigManager:
    _instance: "ConfigManager | None" = None

    def __new__(cls) -> "ConfigManager":
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._data: dict[str, Any] = {}
            cls._instance._loaded = False
        return cls._instance

    def load(self) -> None:
        self._data = {
            "app": _load_file("app.yaml"),
            "sources": _load_file("sources.yaml"),
            "prompts": _load_file("prompts.yaml"),
            "platforms": _load_file("platforms.yaml"),
        }
        self._loaded = True
        logger.info("Config loaded from %s", _CONFIG_DIR)

    def reload(self) -> None:
        self.load()
        logger.info("Config hot-reloaded")

    def get(self, *keys: str, default: Any = None) -> Any:
        node = self._data
        for key in keys:
            if not isinstance(node, dict):
                return default
            node = node.get(key, default)
            if node is default:
                return default
        return node

    def app(self) -> dict[str, Any]:
        return self._data.get("app", {})

    def sources(self) -> list[dict[str, Any]]:
        return self._data.get("sources", {}).get("sources", [])

    def platforms(self) -> list[dict[str, Any]]:
        return self._data.get("platforms", {}).get("platforms", [])

    def prompts(self) -> dict[str, Any]:
        return self._data.get("prompts", {}).get("prompts", {})

    async def watch(self) -> None:
        """Watch config directory for changes and hot-reload."""
        mtimes: dict[str, float] = {}
        files = ["app.yaml", "sources.yaml", "prompts.yaml", "platforms.yaml"]
        while True:
            await asyncio.sleep(10)
            changed = False
            for f in files:
                path = _CONFIG_DIR / f
                try:
                    mtime = path.stat().st_mtime
                    if mtimes.get(f) != mtime:
                        mtimes[f] = mtime
                        changed = True
                except FileNotFoundError:
                    pass
            if changed:
                try:
                    self.reload()
                except Exception as exc:
                    logger.error("Config reload failed: %s", exc)


config = ConfigManager()
