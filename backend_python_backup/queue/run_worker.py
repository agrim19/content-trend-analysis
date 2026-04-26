"""Standalone worker entrypoint for the Docker worker service."""
import asyncio
import logging
import os

from config_manager import config
from queue.worker import get_worker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)


async def main() -> None:
    config.load()
    worker = get_worker()
    await worker.connect()
    logger.info("Worker process started")
    await worker.start()


if __name__ == "__main__":
    asyncio.run(main())
