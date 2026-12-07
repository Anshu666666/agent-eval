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
_CHECKPOINTERS: dict[Path, SqliteSaver] = {}
_STORES: dict[Path, SqliteStore] = {}
_CONV_CONNS: dict[Path, sqlite3.Connection] = {}


def get_checkpointer(config: AgentConfig | None = None) -> SqliteSaver:
    """Return a shared, persistent SQLite checkpointer for LangGraph threads."""
    cfg = config or AgentConfig()
    db_path = cfg.checkpoint_db_path.resolve()
    with _LOCK:
        saver = _CHECKPOINTERS.get(db_path)
        if saver is None:
            db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(
                str(db_path),
                check_same_thread=False,
                isolation_level=None,
            )
            conn.execute("PRAGMA journal_mode=WAL;")
            saver = SqliteSaver(conn)
            saver.setup()
            _CHECKPOINTERS[db_path] = saver
        return saver


def get_memory_store(config: AgentConfig | None = None) -> SqliteStore:
    """Return a shared, persistent SQLite BaseStore for user-scoped /memories/."""
    cfg = config or AgentConfig()
    db_path = cfg.memory_db_path.resolve()
    with _LOCK:
        store = _STORES.get(db_path)
        if store is None:
            db_path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(
                str(db_path),
                check_same_thread=False,
                isolation_level=None,
            )
            conn.execute("PRAGMA journal_mode=WAL;")
            store = SqliteStore(conn)
            store.setup()
            _STORES[db_path] = store
        return store


def _get_conv_conn(config: AgentConfig | None = None) -> sqlite3.Connection:
    cfg = config or AgentConfig()
    db_path = (cfg.checkpoint_db_path.parent / "conversations.db").resolve()
    with _LOCK:
        conn = _CONV_CONNS.get(db_path)
        if conn is None:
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
                    run_checkpoints_json TEXT NOT NULL DEFAULT '{}',
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            try:
                conn.execute(
                    "ALTER TABLE conversations ADD COLUMN run_checkpoints_json TEXT NOT NULL DEFAULT '{}'"
                )
            except sqlite3.OperationalError as exc:
                if "duplicate column name" not in str(exc).lower():
                    raise
            conn.commit()
            _CONV_CONNS[db_path] = conn
        return conn


def _parse_json_dict(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def get_checkpoint_snapshot_info(
    saver: Any,
    thread_id: str,
) -> tuple[str | None, list[list[Any]]]:
    """Return the latest root (ns='') checkpoint_id and its current writes primary keys."""
    if saver is None:
        return None, []
    try:
        tup = saver.get_tuple({"configurable": {"thread_id": thread_id, "checkpoint_ns": ""}})
    except Exception:
        return None, []
    if tup is None:
        return None, []
    cid = tup.config.get("configurable", {}).get("checkpoint_id") or tup.checkpoint.get("id")
    if not cid:
        return None, []
    if isinstance(saver, SqliteSaver):
        try:
            with saver.cursor(transaction=False) as cur:
                cur.execute(
                    "SELECT task_id, idx FROM writes WHERE thread_id = ? AND checkpoint_ns = '' AND checkpoint_id = ?",
                    (str(thread_id), str(cid)),
                )
                write_keys = [[row[0], row[1]] for row in cur.fetchall()]
            return str(cid), write_keys
        except Exception:
            return str(cid), []
    return str(cid), []


def record_conversation_run(
    *,
    thread_id: str,
    user_id: str,
    question: str,
    model: str,
    run_id: str,
    status: str = "running",
    checkpoint_id: str | None = None,
    parent_checkpoint_id: str | None = None,
    write_keys: list[list[Any]] | None = None,
    config: AgentConfig | None = None,
) -> None:
    """Upsert conversation metadata so threads can be listed, resumed, and truncated safely."""
    conn = _get_conv_conn(config)
    now = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        row = conn.execute(
            "SELECT title, run_ids_json, run_checkpoints_json, created_at FROM conversations WHERE thread_id = ?",
            (thread_id,),
        ).fetchone()
        if row is None:
            run_ids = [run_id]
            run_ckpts: dict[str, Any] = {}
            entry: dict[str, Any] = {"status": status}
            if checkpoint_id is not None:
                entry["checkpoint_id"] = checkpoint_id
            if parent_checkpoint_id is not None:
                entry["parent_checkpoint_id"] = parent_checkpoint_id
            if write_keys is not None:
                entry["write_keys"] = write_keys
            run_ckpts[run_id] = entry
            conn.execute(
                """
                INSERT INTO conversations
                (thread_id, user_id, title, model, run_ids_json, run_checkpoints_json, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    thread_id,
                    user_id,
                    question[:120],
                    model,
                    json.dumps(run_ids),
                    json.dumps(run_ckpts),
                    status,
                    now,
                    now,
                ),
            )
        else:
            run_ids = json.loads(row[1])
            if run_id not in run_ids:
                run_ids.append(run_id)
            run_ckpts = _parse_json_dict(row[2])
            prev_entry = run_ckpts.get(run_id)
            entry = dict(prev_entry) if isinstance(prev_entry, dict) else {}
            entry["status"] = status
            if checkpoint_id is not None:
                entry["checkpoint_id"] = checkpoint_id
            if parent_checkpoint_id is not None and "parent_checkpoint_id" not in entry:
                entry["parent_checkpoint_id"] = parent_checkpoint_id
            if write_keys is not None:
                entry["write_keys"] = write_keys
            run_ckpts[run_id] = entry
            conn.execute(
                """
                UPDATE conversations
                SET model = ?, run_ids_json = ?, run_checkpoints_json = ?, status = ?, updated_at = ?
                WHERE thread_id = ?
                """,
                (
                    model,
                    json.dumps(run_ids),
                    json.dumps(run_ckpts),
                    status,
                    now,
                    thread_id,
                ),
            )
        conn.commit()


def truncate_sqlite_checkpoints(
    saver: SqliteSaver,
    *,
    thread_id: str,
    keep_checkpoint_id: str,
    keep_write_keys: list[list[Any]] | None = None,
) -> dict[str, Any]:
    """Prune checkpoints & writes strictly after `keep_checkpoint_id` without breaking DeltaChannel chains.

    DeepAgents models `messages` with `DeltaChannel(..., snapshot_frequency=50)`.
    LangGraph's `SqliteSaver.get_delta_channel_history` walks backward via
    `parent_checkpoint_id` from the head checkpoint until reaching `_DeltaSnapshot`.
    Preserving the complete root ancestor chain ending at `keep_checkpoint_id` and
    deleting only checkpoints outside that ancestor chain (plus child-namespace
    checkpoints spawned from deleted roots, and post-turn writes added onto
    `keep_checkpoint_id` by later resumed runs) keeps DeltaChannel replay intact.
    """
    tid = str(thread_id)
    keep_cid = str(keep_checkpoint_id)
    with saver.cursor() as cur:
        cur.execute(
            """
            SELECT checkpoint_ns, checkpoint_id, parent_checkpoint_id, metadata
            FROM checkpoints
            WHERE thread_id = ?
            """,
            (tid,),
        )
        all_rows = cur.fetchall()

        root_parents: dict[str, str | None] = {}
        child_rows: list[tuple[str, str, str | None, dict[str, Any]]] = []
        for ns, cid, parent_cid, raw_meta in all_rows:
            if ns == "":
                root_parents[cid] = parent_cid
            else:
                meta_dict: dict[str, Any] = {}
                if raw_meta:
                    try:
                        decoded = raw_meta.decode("utf-8", "ignore") if isinstance(raw_meta, (bytes, bytearray)) else str(raw_meta)
                        parsed_meta = json.loads(decoded)
                        if isinstance(parsed_meta, dict):
                            meta_dict = parsed_meta
                    except Exception:
                        meta_dict = {}
                child_rows.append((ns, cid, parent_cid, meta_dict))

        if keep_cid not in root_parents:
            return {
                "found": False,
                "deleted_checkpoints": 0,
                "deleted_writes": 0,
            }

        keep_root_cids: set[str] = set()
        curr: str | None = keep_cid
        while curr and curr in root_parents and curr not in keep_root_cids:
            keep_root_cids.add(curr)
            curr = root_parents[curr]

        delete_root_cids = {cid for cid in root_parents if cid not in keep_root_cids}
        delete_targets: set[tuple[str, str]] = {("", cid) for cid in delete_root_cids}
        deleted_cid_set: set[str] = set(delete_root_cids)

        # Propagate deletions into subgraph namespaces (checkpoint_ns != '') whose
        # metadata['parents'] or parent_checkpoint_id descend from a deleted checkpoint.
        changed = True
        while changed:
            changed = False
            for ns, cid, parent_cid, meta_dict in child_rows:
                if (ns, cid) in delete_targets:
                    continue
                parents_map = meta_dict.get("parents")
                parent_refs: set[str] = set()
                if isinstance(parents_map, dict):
                    parent_refs.update(str(v) for v in parents_map.values() if v)
                is_deleted_child = bool(
                    (parent_cid and (ns, parent_cid) in delete_targets)
                    or not parent_refs.isdisjoint(deleted_cid_set)
                )
                if is_deleted_child:
                    delete_targets.add((ns, cid))
                    deleted_cid_set.add(cid)
                    changed = True

        deleted_writes = 0
        deleted_checkpoints = 0
        for ns, cid in delete_targets:
            cur.execute(
                "DELETE FROM writes WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?",
                (tid, ns, cid),
            )
            deleted_writes += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
            cur.execute(
                "DELETE FROM checkpoints WHERE thread_id = ? AND checkpoint_ns = ? AND checkpoint_id = ?",
                (tid, ns, cid),
            )
            deleted_checkpoints += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0

        # If a subsequent resumed run attached pending writes (e.g. __resume__ or
        # resumed task outputs) directly onto `keep_cid`, strip any writes added
        # after `keep_cid` finished at the end of the restored turn.
        if keep_write_keys is not None:
            allowed_keys = {(str(item[0]), int(item[1])) for item in keep_write_keys if len(item) >= 2}
            cur.execute(
                "SELECT task_id, idx FROM writes WHERE thread_id = ? AND checkpoint_ns = '' AND checkpoint_id = ?",
                (tid, keep_cid),
            )
            existing_rows = cur.fetchall()
            for task_id, idx in existing_rows:
                if (str(task_id), int(idx)) not in allowed_keys:
                    cur.execute(
                        "DELETE FROM writes WHERE thread_id = ? AND checkpoint_ns = '' AND checkpoint_id = ? AND task_id = ? AND idx = ?",
                        (tid, keep_cid, task_id, idx),
                    )
                    deleted_writes += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0

        return {
            "found": True,
            "deleted_checkpoints": deleted_checkpoints,
            "deleted_writes": deleted_writes,
        }


def truncate_conversation_to_run(
    thread_id: str,
    run_id: str,
    config: AgentConfig | None = None,
) -> dict[str, Any] | None:
    """Truncate a conversation's persisted run list and SQLite LangGraph checkpoints to `run_id`."""
    cfg = config or AgentConfig()
    conn = _get_conv_conn(cfg)
    now = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        row = conn.execute(
            """
            SELECT run_ids_json, run_checkpoints_json, status
            FROM conversations
            WHERE thread_id = ?
            """,
            (thread_id,),
        ).fetchone()
        if row is None:
            return None

        run_ids: list[str] = json.loads(row[0])
        if run_id not in run_ids:
            raise ValueError(f"Run '{run_id}' does not belong to thread '{thread_id}'")

        target_idx = run_ids.index(run_id)
        kept_run_ids = run_ids[: target_idx + 1]
        removed_run_ids = run_ids[target_idx + 1 :]
        run_ckpts = _parse_json_dict(row[1])
        kept_run_ckpts = {rid: run_ckpts[rid] for rid in kept_run_ids if rid in run_ckpts}

        target_entry = run_ckpts.get(run_id) if isinstance(run_ckpts.get(run_id), dict) else {}
        keep_cid: str | None = target_entry.get("checkpoint_id")
        keep_write_keys: list[list[Any]] | None = target_entry.get("write_keys")

        if not keep_cid and removed_run_ids:
            next_entry = run_ckpts.get(removed_run_ids[0])
            if isinstance(next_entry, dict) and next_entry.get("parent_checkpoint_id"):
                keep_cid = str(next_entry["parent_checkpoint_id"])
                keep_write_keys = None

        restored_status = str(target_entry.get("status") or "")
        if not restored_status:
            tpath = cfg.traces_dir / f"{run_id}.jsonl"
            if tpath.exists():
                lines = [ln for ln in tpath.read_text(encoding="utf-8").splitlines() if ln.strip()]
                if lines:
                    last_ev = json.loads(lines[-1])
                    if last_ev.get("event_type") == "error":
                        restored_status = "error"
                    elif last_ev.get("payload", {}).get("interrupted"):
                        restored_status = "interrupted"
            if not restored_status:
                restored_status = "done" if target_idx < len(run_ids) - 1 else str(row[2] or "done")

    ckpt_result = {
        "found": False,
        "deleted_checkpoints": 0,
        "deleted_writes": 0,
    }
    if keep_cid:
        saver = get_checkpointer(cfg)
        ckpt_result = truncate_sqlite_checkpoints(
            saver,
            thread_id=thread_id,
            keep_checkpoint_id=keep_cid,
            keep_write_keys=keep_write_keys,
        )

    with _LOCK:
        conn.execute(
            """
            UPDATE conversations
            SET run_ids_json = ?, run_checkpoints_json = ?, status = ?, updated_at = ?
            WHERE thread_id = ?
            """,
            (
                json.dumps(kept_run_ids),
                json.dumps(kept_run_ckpts),
                restored_status,
                now,
                thread_id,
            ),
        )
        conn.commit()

    return {
        "thread_id": thread_id,
        "restored_run_id": run_id,
        "checkpoint_id": keep_cid,
        "checkpoint_truncated": bool(ckpt_result["found"]),
        "deleted_checkpoints": ckpt_result["deleted_checkpoints"],
        "deleted_writes": ckpt_result["deleted_writes"],
        "kept_run_ids": kept_run_ids,
        "removed_run_ids": removed_run_ids,
        "status": restored_status,
    }


def list_conversations(
    limit: int = 50,
    user_id: str | None = None,
    config: AgentConfig | None = None,
) -> list[dict[str, Any]]:
    """List saved conversations ordered by most recently updated."""
    conn = _get_conv_conn(config)
    with _LOCK:
        if user_id:
            rows = conn.execute(
                """
                SELECT thread_id, user_id, title, model, run_ids_json, status, created_at, updated_at
                FROM conversations
                WHERE user_id = ?
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (user_id, limit),
            ).fetchall()
        else:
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


def clear_all_history(config: AgentConfig | None = None) -> dict[str, int]:
    """Clear all stored conversations, LangGraph checkpoints, trace files, and run logs."""
    cfg = config or AgentConfig()
    conn = _get_conv_conn(cfg)
    saver = get_checkpointer(cfg)

    with _LOCK:
        cur = conn.execute("DELETE FROM conversations")
        cleared_threads = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()

    with saver.cursor() as ckpt_cur:
        ckpt_cur.execute("DELETE FROM writes")
        cleared_writes = ckpt_cur.rowcount if ckpt_cur.rowcount and ckpt_cur.rowcount > 0 else 0
        ckpt_cur.execute("DELETE FROM checkpoints")
        cleared_checkpoints = ckpt_cur.rowcount if ckpt_cur.rowcount and ckpt_cur.rowcount > 0 else 0

    cleared_traces = 0
    if cfg.traces_dir.exists():
        for p in cfg.traces_dir.glob("*.jsonl"):
            p.unlink(missing_ok=True)
            cleared_traces += 1
        for sub in ("tables", "plots"):
            subdir = cfg.traces_dir / sub
            if subdir.exists():
                for p in subdir.iterdir():
                    if p.is_file():
                        p.unlink(missing_ok=True)

    cleared_logs = 0
    if cfg.logs_dir.exists():
        for p in cfg.logs_dir.glob("*.log"):
            p.unlink(missing_ok=True)
            cleared_logs += 1

    return {
        "cleared_threads": cleared_threads,
        "cleared_checkpoints": cleared_checkpoints,
        "cleared_writes": cleared_writes,
        "cleared_traces": cleared_traces,
        "cleared_logs": cleared_logs,
    }
