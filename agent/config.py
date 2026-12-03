"""Configuration and OpenRouter model builder for agent-v1."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv
from langchain_openai import ChatOpenAI

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")


@dataclass
class RunContext:
    """Per-run runtime context passed to DeepAgents for user-scoped memory isolation."""

    user_id: str = "default_user"


@dataclass
class AgentConfig:
    """Toggleable configuration for agent-v1 and ablation experiments."""

    version: str = "agent-v1"
    model_name: str = field(
        default_factory=lambda: os.getenv("OLLIST_MODEL", "nvidia/nemotron-3.5-lightning:free")
    )
    temperature: float = 0.0
    max_tokens: int = 4096

    # Ablation flags (Balanced mode defaults)
    enable_critic: bool = False
    enable_semantic_layer: bool = True
    enable_clarification: bool = True
    enable_memory: bool = True

    # DB & safety limits
    db_path: Path = field(default_factory=lambda: ROOT_DIR / "data" / "olist.duckdb")
    checkpoint_db_path: Path = field(
        default_factory=lambda: ROOT_DIR / "data" / "checkpoints.db"
    )
    memory_db_path: Path = field(
        default_factory=lambda: ROOT_DIR / "data" / "memory_store.db"
    )
    metrics_path: Path = field(
        default_factory=lambda: ROOT_DIR / "semantic_layer" / "metrics.yaml"
    )
    traces_dir: Path = field(default_factory=lambda: ROOT_DIR / "traces")
    logs_dir: Path = field(default_factory=lambda: ROOT_DIR / "logs")
    max_sql_rows: int = 200
    sql_timeout_seconds: float = 10.0
    recursion_limit: int = 30


def build_chat_model(config: AgentConfig) -> ChatOpenAI:
    """Construct a ChatOpenAI instance pointed at OpenRouter."""
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError(
            "OPENROUTER_API_KEY is not set. Add it to .env or your environment."
        )
    base_url = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
    return ChatOpenAI(
        model=config.model_name,
        api_key=api_key,
        base_url=base_url,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        model_kwargs={"parallel_tool_calls": True},
        default_headers={
            "HTTP-Referer": "https://github.com/anshuman/olist-agent-eval",
            "X-Title": "Olist Analytics Agent",
        },
    )
