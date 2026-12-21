"""Unified typed RunEvent schema, JSONL trace recorder, and clean formatted run logger.

Every live run, stored trace, eval harness run, and playground UI replay
consumes the RunEvent JSONL format, while logs/<run_id>.log stores a clean,
un-escaped human-readable execution log.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from pydantic import BaseModel, Field

EventType = Literal[
    "run_started",
    "plan_updated",
    "reasoning",
    "subagent_started",
    "schema_attached",
    "subagent_finished",
    "result_tables_selected",
    "tool_call_started",
    "tool_call_finished",
    "sql_executed",
    "plot_generated",
    "critic_verdict",
    "clarification_requested",
    "clarification_answered",
    "answer_chunk",
    "run_finished",
    "run_warning",
    "error",
]


class RunEvent(BaseModel):
    """Single typed event emitted during an agent run."""

    run_id: str
    seq: int
    timestamp: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    event_type: EventType
    actor: str = "orchestrator"  # "orchestrator" or subagent name
    ns: list[str] = Field(default_factory=list)
    payload: dict[str, Any] = Field(default_factory=dict)


def _expand_nested_json(obj: Any) -> Any:
    """Recursively parse JSON-encoded string fields (e.g. output_preview) for clean log readability."""
    if isinstance(obj, dict):
        return {k: _expand_nested_json(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_expand_nested_json(v) for v in obj]
    if isinstance(obj, str):
        stripped = obj.strip()
        if (stripped.startswith("{") and stripped.endswith("}")) or (
            stripped.startswith("[") and stripped.endswith("]")
        ):
            try:
                return _expand_nested_json(json.loads(stripped))
            except json.JSONDecodeError:
                return obj
    return obj


class TraceRecorder:
    """Appends RunEvent records to traces/<run_id>.jsonl and clean formatted logs to logs/<run_id>.log."""

    def __init__(
        self,
        run_id: str,
        traces_dir: Path,
        logs_dir: Path | None = None,
    ) -> None:
        self.run_id = run_id
        self.traces_dir = traces_dir
        self.traces_dir.mkdir(parents=True, exist_ok=True)
        self.path = self.traces_dir / f"{run_id}.jsonl"

        self.logs_dir = logs_dir or (traces_dir.parent / "logs")
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        self.log_path = self.logs_dir / f"{run_id}.log"

        self._seq = 0
        self.events: list[RunEvent] = []

    def _format_log_line(self, ev: RunEvent) -> str:
        header = f"[{ev.timestamp}] #{ev.seq:03d} [{ev.event_type.upper()}] actor={ev.actor}"
        if ev.ns:
            header += f" ns={'/'.join(ev.ns)}"
        expanded = _expand_nested_json(ev.payload)
        body = json.dumps(expanded, indent=2, ensure_ascii=False, default=str)
        # Convert literal \n inside multiline prose/SQL values to actual indented lines for readability
        return f"{header}\n{body}\n{'─' * 72}\n"

    def emit(
        self,
        event_type: EventType,
        payload: dict[str, Any] | None = None,
        actor: str = "orchestrator",
        ns: tuple[str, ...] | list[str] = (),
    ) -> RunEvent:
        self._seq += 1
        ev = RunEvent(
            run_id=self.run_id,
            seq=self._seq,
            event_type=event_type,
            actor=actor,
            ns=list(ns),
            payload=payload or {},
        )
        self.events.append(ev)
        with self.path.open("a", encoding="utf-8") as f:
            f.write(ev.model_dump_json() + "\n")
        with self.log_path.open("a", encoding="utf-8") as lf:
            lf.write(self._format_log_line(ev))
        return ev
