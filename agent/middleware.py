"""Dynamic state-backed semantic context and selective schema attachment middlewares."""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Annotated, Any, NotRequired

import duckdb
from deepagents.graph import DeepAgentState
from langchain.agents.middleware.types import (
    AgentMiddleware,
    ModelRequest,
    ModelResponse,
    PrivateStateAttr,
)
from langchain.messages import SystemMessage
from langchain.tools.tool_node import ToolCallRequest
from langgraph.runtime import Runtime

_TABLES_TAG_RE = re.compile(r"\[TABLES:\s*([^\]]+)\]", re.IGNORECASE)
logger = logging.getLogger(__name__)


class OlistAgentState(DeepAgentState):
    """DeepAgentState extended with orchestrator-only semantic_context and scoped attached_schemas."""

    semantic_context: Annotated[str, PrivateStateAttr]
    attached_schemas: NotRequired[dict[str, Any]]


def parse_requested_tables(description: str) -> list[str]:
    """Extract table names from a `[TABLES: t1, t2, ...]` directive in a task description."""
    match = _TABLES_TAG_RE.search(description or "")
    if not match:
        return []
    raw = match.group(1)
    seen: set[str] = set()
    tables: list[str] = []
    for part in raw.split(","):
        name = part.strip().strip("`\"'")
        if name and name not in seen:
            seen.add(name)
            tables.append(name)
    return tables


def load_duckdb_table_schemas(
    db_path: Path, table_names: list[str] | None = None
) -> dict[str, Any]:
    """Load exact column names, types, and row counts from read-only DuckDB."""
    if not db_path.exists():
        return {}
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        all_tables = [r[0] for r in con.execute("SHOW TABLES").fetchall()]
        if table_names is None:
            targets = all_tables
        else:
            targets = [t for t in table_names if t in all_tables]
        out: dict[str, Any] = {}
        for tbl in targets:
            cnt = con.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
            cols = con.execute(f"DESCRIBE {tbl}").fetchall()
            out[tbl] = {
                "row_count": cnt,
                "columns": [{"name": c[0], "type": c[1]} for c in cols],
            }
        return out
    finally:
        con.close()


def _append_to_system_message(
    system_message: SystemMessage | None, extra_text: str
) -> SystemMessage:
    if system_message is None:
        return SystemMessage(content=extra_text)
    if isinstance(system_message.content, str):
        return SystemMessage(content=f"{system_message.content}\n\n{extra_text}")
    blocks = list(system_message.content)
    blocks.append({"type": "text", "text": f"\n\n{extra_text}"})
    return SystemMessage(content=blocks)


class SemanticContextMiddleware(AgentMiddleware):
    """Loads full semantic context into orchestrator-only state before the first LLM call."""

    state_schema = OlistAgentState

    def __init__(self, db_path: Path, semantic_text: str = "") -> None:
        super().__init__()
        self.db_path = db_path
        self.semantic_text = semantic_text.strip()

    def before_agent(
        self, state: OlistAgentState, runtime: Runtime[Any]
    ) -> dict[str, Any] | None:
        if state.get("semantic_context"):
            return None
        parts: list[str] = []
        if self.semantic_text:
            parts.append(
                "## Semantic Layer (metrics.yaml — Orchestrator State)\n"
                f"```yaml\n{self.semantic_text}\n```"
            )
        if self.db_path.exists():
            con = duckdb.connect(str(self.db_path), read_only=True)
            try:
                tables = [r[0] for r in con.execute("SHOW TABLES").fetchall()]
                if tables:
                    parts.append(
                        "## Available DuckDB Tables\n"
                        + ", ".join(f"`{t}`" for t in tables)
                    )
            finally:
                con.close()
        if not parts:
            return None
        return {"semantic_context": "\n\n".join(parts)}

    def wrap_model_call(
        self,
        request: ModelRequest[Any],
        handler: Any,
    ) -> ModelResponse[Any]:
        sem = request.state.get("semantic_context") if isinstance(request.state, dict) else None
        if not sem:
            return handler(request)
        updated_sys = _append_to_system_message(request.system_message, str(sem))
        return handler(request.override(system_message=updated_sys))


class SchemaAttachmentMiddleware(AgentMiddleware):
    """Populates `attached_schemas` in state when the orchestrator calls `task`."""

    state_schema = OlistAgentState

    def __init__(self, db_path: Path) -> None:
        super().__init__()
        self.db_path = db_path

    def wrap_tool_call(
        self,
        request: ToolCallRequest,
        handler: Any,
    ) -> Any:
        if request.tool_call.get("name") == "task":
            args = request.tool_call.get("args") or {}
            desc = str(args.get("description") or "")
            tables = parse_requested_tables(desc)
            if not tables:
                logger.warning(
                    "SchemaAttachmentMiddleware: no [TABLES: ...] tag found in task description; "
                    "falling back to all DuckDB table schemas."
                )
            schemas = load_duckdb_table_schemas(
                self.db_path, tables if tables else None
            )
            if isinstance(request.state, dict):
                request.state["attached_schemas"] = schemas
        return handler(request)


class SubagentSchemaMiddleware(AgentMiddleware):
    """Injects `state['attached_schemas']` into the subagent's system prompt via wrap_model_call."""

    state_schema = OlistAgentState

    def wrap_model_call(
        self,
        request: ModelRequest[Any],
        handler: Any,
    ) -> ModelResponse[Any]:
        schemas = request.state.get("attached_schemas") if isinstance(request.state, dict) else None
        if not schemas:
            return handler(request)
        block = (
            "## Attached Table Schemas (Selected for This Task)\n"
            "Use ONLY these exact column names and types:\n"
            f"```json\n{json.dumps(schemas, indent=2)}\n```"
        )
        updated_sys = _append_to_system_message(request.system_message, block)
        return handler(request.override(system_message=updated_sys))
