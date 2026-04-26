import importlib
import logging
import pkgutil
from pathlib import Path
from typing import Any

from sources.base import BaseSource

logger = logging.getLogger(__name__)

_registry: dict[str, type[BaseSource]] = {}


def _autodiscover() -> None:
    """Import every module in the sources/ package so subclasses register themselves."""
    pkg_dir = Path(__file__).parent
    for _, module_name, _ in pkgutil.iter_modules([str(pkg_dir)]):
        if module_name.startswith("_") or module_name in ("base", "registry"):
            continue
        full_name = f"sources.{module_name}"
        try:
            importlib.import_module(full_name)
        except Exception as exc:
            logger.warning("Failed to import source module %s: %s", full_name, exc)


def _collect() -> None:
    for cls in BaseSource.__subclasses__():
        if hasattr(cls, "source_type") and cls.source_type:
            _registry[cls.source_type] = cls
            logger.debug("Registered source type: %s -> %s", cls.source_type, cls.__name__)


def get_source_registry() -> dict[str, type[BaseSource]]:
    if not _registry:
        _autodiscover()
        _collect()
    return _registry


def build_source(source_type: str, source_id: str, config: dict[str, Any]) -> BaseSource:
    registry = get_source_registry()
    cls = registry.get(source_type)
    if cls is None:
        raise ValueError(
            f"Unknown source type: '{source_type}'. "
            f"Available: {list(registry.keys())}"
        )
    return cls(source_id=source_id, config=config)
