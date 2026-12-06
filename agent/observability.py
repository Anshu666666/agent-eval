"""Langfuse v5 OpenTelemetry observability & evaluation helpers for DeepAgents."""

from __future__ import annotations

import os
from typing import Any

from dotenv import load_dotenv

from agent.config import ROOT_DIR, AgentConfig


def is_langfuse_enabled() -> bool:
    """Return True when Langfuse keys are configured and tracing is not explicitly disabled."""
    if not os.getenv("PYTEST_CURRENT_TEST"):
        load_dotenv(ROOT_DIR / ".env", override=False)
    flag = os.getenv("LANGFUSE_TRACING_ENABLED", "true").strip().lower()
    if flag in {"0", "false", "no", "off"}:
        return False
    return bool(
        os.getenv("LANGFUSE_PUBLIC_KEY", "").strip()
        and os.getenv("LANGFUSE_SECRET_KEY", "").strip()
    )


def get_langfuse_status(*, verify_auth: bool = False) -> dict[str, Any]:
    """Return current Langfuse configuration and optional connectivity check."""
    pub = bool(os.getenv("LANGFUSE_PUBLIC_KEY", "").strip())
    sec = bool(os.getenv("LANGFUSE_SECRET_KEY", "").strip())
    base_url = (
        os.getenv("LANGFUSE_BASE_URL")
        or os.getenv("LANGFUSE_HOST")
        or "https://cloud.langfuse.com"
    )
    enabled = is_langfuse_enabled()
    auth_ok: bool | None = None
    error: str | None = None

    if enabled and verify_auth:
        try:
            from langfuse import get_client

            auth_ok = bool(get_client().auth_check())
        except Exception as exc:
            auth_ok = False
            error = str(exc)

    return {
        "enabled": enabled,
        "public_key_set": pub,
        "secret_key_set": sec,
        "base_url": base_url,
        "auth_ok": auth_ok,
        "error": error,
    }


def build_langfuse_run_config(
    cfg: AgentConfig,
    *,
    thread_id: str,
    user_id: str,
    run_id: str,
) -> tuple[Any | None, dict[str, Any]]:
    """Build `(CallbackHandler, metadata)` for `agent.stream` when Langfuse is enabled."""
    if not is_langfuse_enabled():
        return None, {}

    try:
        from langfuse.langchain import CallbackHandler

        handler = CallbackHandler()
        tags = [
            cfg.version,
            cfg.model_name.split("/")[-1],
            f"critic:{int(cfg.enable_critic)}",
            f"semantic:{int(cfg.enable_semantic_layer)}",
        ]
        metadata: dict[str, Any] = {
            "langfuse_session_id": thread_id,
            "langfuse_user_id": user_id,
            "langfuse_tags": tags,
            "run_id": run_id,
            "model": cfg.model_name,
            "enable_critic": cfg.enable_critic,
            "enable_semantic_layer": cfg.enable_semantic_layer,
            "enable_clarification": cfg.enable_clarification,
            "enable_memory": cfg.enable_memory,
        }
        return handler, metadata
    except Exception:
        return None, {}


def finalize_langfuse_trace(
    handler: Any | None,
    *,
    run_id: str,
    sql_count: int,
    interrupted: bool,
    elapsed_ms: float,
) -> tuple[str | None, str | None]:
    """Attach operational scores, flush Langfuse spans, and return `(trace_id, trace_url)`."""
    if handler is None:
        return None, None

    trace_id: str | None = getattr(handler, "last_trace_id", None)
    trace_url: str | None = None
    try:
        from langfuse import get_client

        client = get_client()
        if trace_id:
            client.create_score(
                name="sql_count",
                value=float(sql_count),
                trace_id=trace_id,
                data_type="NUMERIC",
                comment=f"run_id={run_id}",
            )
            client.create_score(
                name="interrupted",
                value=1.0 if interrupted else 0.0,
                trace_id=trace_id,
                data_type="BOOLEAN",
                comment=f"run_id={run_id}",
            )
            client.create_score(
                name="latency_seconds",
                value=round(elapsed_ms / 1000.0, 3),
                trace_id=trace_id,
                data_type="NUMERIC",
            )
            trace_url = client.get_trace_url(trace_id=trace_id)
        client.flush()
    except Exception:
        pass
    return trace_id, trace_url
