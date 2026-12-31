"""Configuration and OpenRouter model builder for agent-v1."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv
from langchain_openai import ChatOpenAI

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")


DEFAULT_DATASET = "olist"


def active_dataset() -> str:
    """Dataset selected via EVALLENS_DATASET (default: olist)."""
    return (os.getenv("EVALLENS_DATASET") or DEFAULT_DATASET).strip().lower()


def dataset_paths(name: str | None = None) -> dict[str, Path]:
    """Resolve a dataset's files by convention, so a new dataset needs no code changes.

    olist keeps its original layout. Any other <name> uses:
      data/<name>.duckdb, semantic_layer/<name>/metrics.yaml (+ harness_rules.yaml),
      benchmarks/<name>/questions.jsonl (Gold SQL inline per case).
    """
    ds = (name or active_dataset()).strip().lower()
    if ds == DEFAULT_DATASET:
        sem_dir = ROOT_DIR / "semantic_layer"
        questions = ROOT_DIR / "questions.jsonl"
    else:
        sem_dir = ROOT_DIR / "semantic_layer" / ds
        questions = ROOT_DIR / "benchmarks" / ds / "questions.jsonl"
    return {
        "db": ROOT_DIR / "data" / f"{ds}.duckdb",
        "metrics": sem_dir / "metrics.yaml",
        "harness_rules": sem_dir / "harness_rules.yaml",
        "questions": questions,
    }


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
    # OpenRouter unified reasoning control: "" = provider default, "off" = disable
    # reasoning, or "low" | "medium" | "high" effort. Reasoning tokens dominate latency.
    reasoning: str = field(default_factory=lambda: os.getenv("OLLIST_REASONING", ""))
    # Orchestrator rules "you have read-only access" + "report only tool-confirmed actions"
    # (added 2026-12-21 after olist-099). Set OLLIST_WRITE_GUARD=0 to reproduce the
    # pre-change prompt that the 2026-12-20 dev baseline ran with.
    write_guard: bool = field(default_factory=lambda: os.getenv("OLLIST_WRITE_GUARD", "1") != "0")
    # Final-answer rule "copy numbers from the tool result, quote few of them, never retype a
    # result table" (added 2026-12-23 after answers restated result tables with changed values).
    # Off by default until measured on dev; OLLIST_CITE_VALUES=1 turns it on.
    cite_result_values: bool = field(default_factory=lambda: os.getenv("OLLIST_CITE_VALUES", "0") == "1")
    # sql_writer hand-off rule "copy the result rows into your reply" (added 2026-12-31 after the
    # olist-019 context audit: the orchestrator sees only the subagent's final text, which held 4 of
    # 10 rows, and it invented the other 6). Off by default until measured on dev;
    # OLLIST_FULL_HANDOFF=1 turns it on.
    full_handoff: bool = field(default_factory=lambda: os.getenv("OLLIST_FULL_HANDOFF", "0") == "1")
    # Run budget (added 2026-12-23 after olist-080 ran 134 SQL calls / 28 min). When either limit
    # is reached the run stops with status "budget_exceeded" and a short notice as its answer.
    # 0 = no limit (the default, so earlier runs stay comparable). Values from the dev baseline:
    # the worst normal trial used 34 SQL calls and 365 s, so 40 calls / 600 s cut only runaways.
    max_sql_calls: int = field(default_factory=lambda: int(os.getenv("OLLIST_MAX_SQL_CALLS", "0") or 0))
    max_run_seconds: float = field(default_factory=lambda: float(os.getenv("OLLIST_MAX_RUN_SECONDS", "0") or 0))
    # Reasoning models (e.g. Nemotron Lightning) spend most of the budget on hidden
    # reasoning; 4096 caused silent empty outputs (olist-039, run_8a5a38fcca00).
    # OpenRouter caps nemotron-3.5-lightning:free at 65,536 completion tokens.
    max_tokens: int = 16384

    # Ablation flags (Balanced mode defaults)
    enable_critic: bool = False
    enable_semantic_layer: bool = True
    enable_clarification: bool = True
    enable_memory: bool = True

    # DB & safety limits
    db_path: Path = field(default_factory=lambda: dataset_paths()["db"])
    checkpoint_db_path: Path = field(
        default_factory=lambda: ROOT_DIR / "data" / "checkpoints.db"
    )
    memory_db_path: Path = field(
        default_factory=lambda: ROOT_DIR / "data" / "memory_store.db"
    )
    metrics_path: Path = field(default_factory=lambda: dataset_paths()["metrics"])
    traces_dir: Path = field(default_factory=lambda: ROOT_DIR / "traces")
    logs_dir: Path = field(default_factory=lambda: ROOT_DIR / "logs")
    max_sql_rows: int = 200
    sql_timeout_seconds: float = 10.0
    recursion_limit: int = 50


def build_chat_model(config: AgentConfig) -> ChatOpenAI:
    """Construct a ChatOpenAI instance pointed at OpenRouter."""
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError(
            "OPENROUTER_API_KEY is not set. Add it to .env or your environment."
        )
    base_url = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
    extra_body: dict = {}
    reasoning = (config.reasoning or "").strip().lower()
    if reasoning == "off":
        extra_body["reasoning"] = {"enabled": False}
    elif reasoning in {"low", "medium", "high"}:
        extra_body["reasoning"] = {"effort": reasoning}
    elif reasoning:
        raise ValueError(f"Unknown reasoning setting {config.reasoning!r}; use off|low|medium|high.")
    return ChatOpenAI(
        model=config.model_name,
        api_key=api_key,
        base_url=base_url,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        model_kwargs={"parallel_tool_calls": True},
        extra_body=extra_body or None,
        default_headers={
            "HTTP-Referer": "https://github.com/anshuman/olist-agent-eval",
            "X-Title": "Olist Analytics Agent",
        },
    )
