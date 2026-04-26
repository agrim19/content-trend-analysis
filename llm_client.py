"""
Provider-agnostic LLM client.

Switch providers by changing `llm.provider` in config/app.yaml:

  llm:
    provider: "anthropic"          # or "openai"
    model: "claude-sonnet-4-20250514"  # anthropic model
    # model: "gpt-4o"              # openai model
    max_tokens: 4096
    temperature: 0.3
    timeout_seconds: 60

No code changes needed — config hot-reloads automatically.
"""
import logging

from tenacity import retry, stop_after_attempt, wait_exponential

from config_manager import config

logger = logging.getLogger(__name__)

_anthropic_client = None
_openai_client = None


def _get_anthropic():
    global _anthropic_client
    if _anthropic_client is None:
        import anthropic
        _anthropic_client = anthropic.AsyncAnthropic()
    return _anthropic_client


def _get_openai():
    global _openai_client
    if _openai_client is None:
        import openai
        _openai_client = openai.AsyncOpenAI()
    return _openai_client


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=1, max=30),
    reraise=True,
)
async def call_llm(prompt: str) -> str:
    """Call the configured LLM provider and return the text response."""
    llm_cfg = config.get("app", "llm") or {}
    provider: str = llm_cfg.get("provider", "anthropic")
    model: str = llm_cfg.get("model", "claude-sonnet-4-20250514")
    max_tokens: int = llm_cfg.get("max_tokens", 4096)
    temperature: float = llm_cfg.get("temperature", 0.3)
    timeout: int = llm_cfg.get("timeout_seconds", 60)

    logger.debug("LLM call: provider=%s model=%s", provider, model)

    if provider == "anthropic":
        client = _get_anthropic()
        message = await client.messages.create(
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            timeout=timeout,
            messages=[{"role": "user", "content": prompt}],
        )
        return message.content[0].text

    if provider == "openai":
        client = _get_openai()
        response = await client.chat.completions.create(
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            timeout=timeout,
            messages=[{"role": "user", "content": prompt}],
        )
        return response.choices[0].message.content or ""

    raise ValueError(
        f"Unknown LLM provider: '{provider}'. "
        "Set llm.provider to 'anthropic' or 'openai' in config/app.yaml."
    )
