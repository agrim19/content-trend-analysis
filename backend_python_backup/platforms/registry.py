import importlib
import logging
import pkgutil
from pathlib import Path
from typing import Any

from platforms.base import BasePlatform

logger = logging.getLogger(__name__)

_registry: dict[str, type[BasePlatform]] = {}


def _autodiscover() -> None:
    pkg_dir = Path(__file__).parent
    for _, module_name, _ in pkgutil.iter_modules([str(pkg_dir)]):
        if module_name.startswith("_") or module_name in ("base", "registry"):
            continue
        full_name = f"platforms.{module_name}"
        try:
            importlib.import_module(full_name)
        except Exception as exc:
            logger.warning("Failed to import platform module %s: %s", full_name, exc)


def _collect() -> None:
    for cls in BasePlatform.__subclasses__():
        if hasattr(cls, "platform_id") and cls.platform_id:
            _registry[cls.platform_id] = cls
            logger.debug("Registered platform: %s -> %s", cls.platform_id, cls.__name__)


def get_platform_registry() -> dict[str, type[BasePlatform]]:
    if not _registry:
        _autodiscover()
        _collect()
    return _registry


def build_platform(platform_id: str, config: dict[str, Any]) -> BasePlatform:
    registry = get_platform_registry()
    cls = registry.get(platform_id)
    if cls is None:
        raise ValueError(
            f"Unknown platform: '{platform_id}'. "
            f"Available: {list(registry.keys())}"
        )
    return cls(config=config)
