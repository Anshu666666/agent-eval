"""Persistent SQLite storage for benchmark evaluation runs (data/evals.db).

Kept separate from conversations.db so clearing chat history does not erase
benchmark evaluation records, while storing thread_id and run_id links back to
live/recorded traces in traces/<run_id>.jsonl.
"""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from agent.config import AgentConfig

_LOCK = threading.Lock()
_EVAL_CONNS: dict[Path, sqlite3.Connection] = {}
_MAX_STORED_ROWS = 50


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _resolve_db_path(config: AgentConfig | None = None, db_path: Path | None = None) -> Path:
    if db_path is not None:
        return db_path.resolve()
    cfg = config or AgentConfig()
    return (cfg.checkpoint_db_path.parent / "evals.db").resolve()


def _get_conn(config: AgentConfig | None = None, db_path: Path | None = None) -> sqlite3.Connection:
    resolved = _resolve_db_path(config=config, db_path=db_path)
    with _LOCK:
        conn = _EVAL_CONNS.get(resolved)
        if conn is None:
            resolved.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(resolved), check_same_thread=False)
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS eval_runs (
                    run_id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    tier TEXT NOT NULL,
                    split TEXT,
                    preset TEXT NOT NULL,
                    model_name TEXT NOT NULL,
                    agent_version TEXT NOT NULL,
                    thread_id TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'ui',
                    status TEXT NOT NULL,
                    latency_seconds REAL,
                    sql_count INTEGER NOT NULL DEFAULT 0,
                    tool_calls INTEGER NOT NULL DEFAULT 0,
                    scores_json TEXT NOT NULL DEFAULT '[]',
                    judge_steps_json TEXT NOT NULL DEFAULT '[]',
                    agent_progress_json TEXT NOT NULL DEFAULT '[]',
                    gold_sql TEXT,
                    gold_rows_json TEXT NOT NULL DEFAULT '[]',
                    agent_sqls_json TEXT NOT NULL DEFAULT '[]',
                    final_answer TEXT NOT NULL DEFAULT '',
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_eval_runs_case_created ON eval_runs (case_id, created_at DESC)"
            )
            cols = {r[1] for r in conn.execute("PRAGMA table_info(eval_runs)").fetchall()}
            if "clarifications_json" not in cols:
                # Clarifying questions (question + offered options) are part of the agent's reply.
                conn.execute("ALTER TABLE eval_runs ADD COLUMN clarifications_json TEXT NOT NULL DEFAULT '[]'")
            conn.commit()
            _EVAL_CONNS[resolved] = conn
        return conn


def _parse_json_list(raw: str | None) -> list[Any]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _cap_agent_sqls(agent_sqls: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Persist each query with enough context to audit it later.

    Rows are capped at _MAX_STORED_ROWS; `row_count` keeps the true total and `rows_capped`
    says when the stored rows are a prefix. `table_name` links a result to the
    `[[table:<name>]]` references in the final answer.
    """
    capped: list[dict[str, Any]] = []
    for item in agent_sqls:
        rows = list(item.get("rows") or [])
        total = item.get("row_count")
        capped.append(
            {
                "sql": item.get("sql"),
                "ok": bool(item.get("ok")),
                "table_name": item.get("table_name"),
                "columns": item.get("columns"),
                "row_count": total if total is not None else len(rows),
                "rows": rows[:_MAX_STORED_ROWS],
                "rows_capped": len(rows) > _MAX_STORED_ROWS or bool(item.get("truncated")),
                "error": item.get("error"),
                "subagent": item.get("subagent_instance") or item.get("subagent"),
            }
        )
    return capped


def _row_to_summary(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "run_id": row[0],
        "case_id": row[1],
        "tier": row[2],
        "split": row[3],
        "preset": row[4],
        "model_name": row[5],
        "agent_version": row[6],
        "thread_id": row[7],
        "source": row[8],
        "status": row[9],
        "latency_seconds": row[10],
        "sql_count": row[11],
        "tool_calls": row[12],
        "scores": _parse_json_list(row[13]),
        "error_message": row[14],
        "created_at": row[15],
        "updated_at": row[16],
    }


def _row_to_detail(row: tuple[Any, ...]) -> dict[str, Any]:
    return {
        "run_id": row[0],
        "case_id": row[1],
        "tier": row[2],
        "split": row[3],
        "preset": row[4],
        "model_name": row[5],
        "agent_version": row[6],
        "thread_id": row[7],
        "source": row[8],
        "status": row[9],
        "latency_seconds": row[10],
        "sql_count": row[11],
        "tool_calls": row[12],
        "scores": _parse_json_list(row[13]),
        "judge_steps": _parse_json_list(row[14]),
        "agent_progress": _parse_json_list(row[15]),
        "gold_sql": row[16],
        "gold_rows": _parse_json_list(row[17]),
        "agent_sqls": _parse_json_list(row[18]),
        "final_answer": row[19] or "",
        "error_message": row[20],
        "created_at": row[21],
        "updated_at": row[22],
        "clarifications": _parse_json_list(row[23]) if len(row) > 23 else [],
    }


def record_eval_run_start(
    *,
    run_id: str,
    case_id: str,
    tier: str,
    split: str | None,
    preset: str,
    model_name: str,
    agent_version: str = "agent-v1",
    thread_id: str,
    source: str = "ui",
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> None:
    """Insert or initialize an eval run row in running state."""
    conn = _get_conn(config=config, db_path=db_path)
    now = _now_iso()
    with _LOCK:
        conn.execute(
            """
            INSERT OR REPLACE INTO eval_runs (
                run_id, case_id, tier, split, preset, model_name, agent_version,
                thread_id, source, status, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?)
            """,
            (
                run_id,
                case_id,
                tier,
                split,
                preset,
                model_name,
                agent_version,
                thread_id,
                source,
                now,
                now,
            ),
        )
        conn.commit()


def update_eval_run_gold(
    *,
    run_id: str,
    gold_sql: str | None,
    gold_rows: list[list[Any]] | None = None,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> None:
    """Persist computed gold SQL and capped gold result rows."""
    conn = _get_conn(config=config, db_path=db_path)
    now = _now_iso()
    rows_json = json.dumps((gold_rows or [])[:_MAX_STORED_ROWS], default=str)
    with _LOCK:
        conn.execute(
            """
            UPDATE eval_runs
            SET gold_sql = ?, gold_rows_json = ?, updated_at = ?
            WHERE run_id = ?
            """,
            (gold_sql, rows_json, now, run_id),
        )
        conn.commit()


def update_eval_run_progress(
    *,
    run_id: str,
    agent_sqls: list[dict[str, Any]] | None = None,
    agent_progress: list[str] | None = None,
    judge_steps: list[dict[str, Any]] | None = None,
    sql_count: int | None = None,
    tool_calls: int | None = None,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> None:
    """Incrementally persist in-flight eval progress so refreshes show partial state."""
    conn = _get_conn(config=config, db_path=db_path)
    sets: list[str] = ["updated_at = ?"]
    params: list[Any] = [_now_iso()]
    if agent_sqls is not None:
        sets.append("agent_sqls_json = ?")
        params.append(json.dumps(_cap_agent_sqls(agent_sqls), default=str))
    if agent_progress is not None:
        sets.append("agent_progress_json = ?")
        params.append(json.dumps(agent_progress, default=str))
    if judge_steps is not None:
        sets.append("judge_steps_json = ?")
        params.append(json.dumps(judge_steps, default=str))
    if sql_count is not None:
        sets.append("sql_count = ?")
        params.append(sql_count)
    if tool_calls is not None:
        sets.append("tool_calls = ?")
        params.append(tool_calls)
    params.append(run_id)
    with _LOCK:
        conn.execute(
            f"UPDATE eval_runs SET {', '.join(sets)} WHERE run_id = ?",
            tuple(params),
        )
        conn.commit()


def finish_eval_run(
    *,
    run_id: str,
    status: str,
    latency_seconds: float | None = None,
    sql_count: int = 0,
    tool_calls: int = 0,
    scores: list[dict[str, Any]] | None = None,
    judge_steps: list[dict[str, Any]] | None = None,
    agent_progress: list[str] | None = None,
    agent_sqls: list[dict[str, Any]] | None = None,
    final_answer: str = "",
    error_message: str | None = None,
    clarifications: list[dict[str, Any]] | None = None,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> None:
    """Finalize an eval run row with scores, capped SQL outputs, clarifications and status."""
    conn = _get_conn(config=config, db_path=db_path)
    now = _now_iso()
    with _LOCK:
        conn.execute(
            """
            UPDATE eval_runs
            SET status = ?,
                latency_seconds = ?,
                sql_count = ?,
                tool_calls = ?,
                scores_json = ?,
                judge_steps_json = ?,
                agent_progress_json = ?,
                agent_sqls_json = ?,
                final_answer = ?,
                error_message = ?,
                clarifications_json = ?,
                updated_at = ?
            WHERE run_id = ?
            """,
            (
                status,
                latency_seconds,
                sql_count,
                tool_calls,
                json.dumps(scores or [], default=str),
                json.dumps(judge_steps or [], default=str),
                json.dumps(agent_progress or [], default=str),
                json.dumps(_cap_agent_sqls(agent_sqls or []), default=str),
                final_answer,
                error_message,
                json.dumps(clarifications or [], default=str),
                now,
                run_id,
            ),
        )
        conn.commit()


def get_eval_run(
    run_id: str,
    *,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Return full saved record for a single eval run."""
    conn = _get_conn(config=config, db_path=db_path)
    with _LOCK:
        row = conn.execute(
            """
            SELECT run_id, case_id, tier, split, preset, model_name, agent_version,
                   thread_id, source, status, latency_seconds, sql_count, tool_calls,
                   scores_json, judge_steps_json, agent_progress_json,
                   gold_sql, gold_rows_json, agent_sqls_json,
                   final_answer, error_message, created_at, updated_at,
                   clarifications_json
            FROM eval_runs
            WHERE run_id = ?
            """,
            (run_id,),
        ).fetchone()
    return _row_to_detail(row) if row is not None else None


def list_eval_runs(
    *,
    case_id: str | None = None,
    limit: int = 200,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """List saved eval run summaries ordered newest first."""
    conn = _get_conn(config=config, db_path=db_path)
    safe_limit = max(1, min(limit, 1000))
    with _LOCK:
        if case_id:
            rows = conn.execute(
                """
                SELECT run_id, case_id, tier, split, preset, model_name, agent_version,
                       thread_id, source, status, latency_seconds, sql_count, tool_calls,
                       scores_json, error_message, created_at, updated_at
                FROM eval_runs
                WHERE case_id = ?
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (case_id, safe_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT run_id, case_id, tier, split, preset, model_name, agent_version,
                       thread_id, source, status, latency_seconds, sql_count, tool_calls,
                       scores_json, error_message, created_at, updated_at
                FROM eval_runs
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
    return [_row_to_summary(r) for r in rows]


def get_latest_eval_summaries_by_case(
    *,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> dict[str, dict[str, Any]]:
    """Return per-case run count and latest run summary for enriching /api/evals/cases."""
    conn = _get_conn(config=config, db_path=db_path)
    with _LOCK:
        rows = conn.execute(
            """
            SELECT case_id, run_id, thread_id, preset, status, scores_json, updated_at, source
            FROM eval_runs
            ORDER BY created_at DESC
            """
        ).fetchall()
    summaries: dict[str, dict[str, Any]] = {}
    for row in rows:
        cid = row[0]
        if cid not in summaries:
            summaries[cid] = {
                "run_count": 1,
                "latest_run_id": row[1],
                "latest_thread_id": row[2],
                "latest_preset": row[3],
                "latest_status": row[4],
                "latest_scores": _parse_json_list(row[5]),
                "latest_updated_at": row[6],
                "latest_source": row[7],
            }
        else:
            summaries[cid]["run_count"] += 1
    return summaries


def delete_eval_run(
    run_id: str,
    *,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> bool:
    """Delete a single eval run record. Returns True if a row was removed."""
    conn = _get_conn(config=config, db_path=db_path)
    with _LOCK:
        cur = conn.execute("DELETE FROM eval_runs WHERE run_id = ?", (run_id,))
        conn.commit()
        return bool(cur.rowcount and cur.rowcount > 0)


def clear_eval_runs(
    *,
    config: AgentConfig | None = None,
    db_path: Path | None = None,
) -> int:
    """Delete all eval run records. Returns number of rows removed."""
    conn = _get_conn(config=config, db_path=db_path)
    with _LOCK:
        cur = conn.execute("DELETE FROM eval_runs")
        conn.commit()
        return int(cur.rowcount or 0)


def terminal_eval_status(out: dict[str, Any]) -> tuple[str, str | None]:
    """Map a finished agent run to an evals.db status.

    An empty final answer on a non-interrupted run is never a silent "done":
    it is surfaced as "error" with the truncation warnings as the message.
    """
    if out.get("run_status") == "budget_exceeded":
        msgs = [str(w.get("message")) for w in (out.get("warnings") or []) if w.get("message")]
        return "error", "BUDGET_EXCEEDED: " + ("; ".join(msgs) or "run stopped at its budget")
    if out.get("run_status") == "empty_answer" or (
        not out.get("interrupted") and not str(out.get("answer") or "").strip()
    ):
        msgs = [str(w.get("message")) for w in (out.get("warnings") or []) if w.get("message")]
        return "error", "EMPTY_ANSWER: " + ("; ".join(msgs) or "agent returned no final answer")
    return "done", None
