"""Persistent local SQLite storage for conversations (SqliteSaver) and user memory (SqliteStore)."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.store.sqlite import SqliteStore

from agent.config import AgentConfig

_LOCK = threading.Lock()
_CHECKPOINTER: SqliteSaver | None = None
_STORE: SqliteStore | None = None
_CONV_CONN: sqlite3.Connection | None = None


def get_checkpointer(config: AgentConfig | None = None) -> SqliteSaver:
    """Return a shared, persistent SQLite checkpointer for LangGraph threads."""
    global _CHECKPOINTER
    with _LOCK:
        if _CHECKPOINTER is None:
            cfg = config or AgentConfig()
            cfg.checkpoint_db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(
                str(cfg.checkpoint_db_path),
                check_same_thread=False,
                isolation_level=None,
            )
            conn.execute("PRAGMA journal_mode=WAL;")
            saver = SqliteSaver(conn)
            saver.setup()
            _CHECKPOINTER = saver
        return _CHECKPOINTER


def get_memory_store(config: AgentConfig | None = None) -> SqliteStore:
    """Return a shared, persistent SQLite BaseStore for user-scoped /memories/."""
    global _STORE
    with _LOCK:
        if _STORE is None:
            cfg = config or AgentConfig()
            cfg.memory_db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(
                str(cfg.memory_db_path),
                check_same_thread=False,
                isolation_level=None,
            )
            conn.execute("PRAGMA journal_mode=WAL;")
            store = SqliteStore(conn)
            store.setup()
            _STORE = store
        return _STORE


def _get_conv_conn(config: AgentConfig | None = None) -> sqlite3.Connection:
    global _CONV_CONN
    with _LOCK:
        if _CONV_CONN is None:
            cfg = config or AgentConfig()
            db_path = cfg.checkpoint_db_path.parent / "conversations.db"
            db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(db_path), check_same_thread=False)
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversations (
                    thread_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    model TEXT NOT NULL,
                    run_ids_json TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.commit()
            _CONV_CONN = conn
        return _CONV_CONN


def record_conversation_run(
    *,
    thread_id: str,
    user_id: str,
    question: str,
    model: str,
    run_id: str,
    status: str = "running",
    config: AgentConfig | None = None,
) -> None:
    """Upsert conversation metadata so threads can be listed and resumed across restarts."""
    conn = _get_conv_conn(config)
    now = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        row = conn.execute(
            "SELECT title, run_ids_json, created_at FROM conversations WHERE thread_id = ?",
            (thread_id,),
        ).fetchone()
        if row is None:
            run_ids = [run_id]
            conn.execute(
                """
                INSERT INTO conversations
                (thread_id, user_id, title, model, run_ids_json, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (thread_id, user_id, question[:120], model, json.dumps(run_ids), status, now, now),
            )
        else:
            run_ids = json.loads(row[1])
            if run_id not in run_ids:
                run_ids.append(run_id)
            conn.execute(
                """
                UPDATE conversations
                SET model = ?, run_ids_json = ?, status = ?, updated_at = ?
                WHERE thread_id = ?
                """,
                (model, json.dumps(run_ids), status, now, thread_id),
            )
        conn.commit()


def list_conversations(
    limit: int = 50, config: AgentConfig | None = None
) -> list[dict[str, Any]]:
    """List saved conversations ordered by most recently updated."""
    conn = _get_conv_conn(config)
    with _LOCK:
        rows = conn.execute(
            """
            SELECT thread_id, user_id, title, model, run_ids_json, status, created_at, updated_at
            FROM conversations
            ORDER BY updated_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [
        {
            "thread_id": r[0],
            "user_id": r[1],
            "title": r[2],
            "model": r[3],
            "run_ids": json.loads(r[4]),
            "status": r[5],
            "created_at": r[6],
            "updated_at": r[7],
        }
        for r in rows
    ]


def get_conversation_detail(
    thread_id: str, config: AgentConfig | None = None
) -> dict[str, Any] | None:
    """Return conversation metadata plus all RunEvents across its runs."""
    cfg = config or AgentConfig()
    conn = _get_conv_conn(cfg)
    with _LOCK:
        row = conn.execute(
            """
            SELECT thread_id, user_id, title, model, run_ids_json, status, created_at, updated_at
            FROM conversations
            WHERE thread_id = ?
            """,
            (thread_id,),
        ).fetchone()
    if row is None:
        return None
    run_ids = json.loads(row[4])
    runs = []
    for rid in run_ids:
        tpath = cfg.traces_dir / f"{rid}.jsonl"
        events = []
        if tpath.exists():
            events = [
                json.loads(line)
                for line in tpath.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
        runs.append({"run_id": rid, "events": events})
    return {
        "thread_id": row[0],
        "user_id": row[1],
        "title": row[2],
        "model": row[3],
        "run_ids": run_ids,
        "status": row[5],
        "created_at": row[6],
        "updated_at": row[7],
        "runs": runs,
    }
