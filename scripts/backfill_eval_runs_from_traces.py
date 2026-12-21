r"""Backfill richer per-run records in data/evals.db from the run traces (no agent re-runs).

Runs recorded before 2026-12-21 stored only {sql, ok, rows, error} per query and no structured
clarifications. Every run's full event log is in traces/<run_id>.jsonl, so the missing fields
(table_name, columns, row_count, rows_capped, subagent; clarification question + options) can be
recovered exactly.

Safety:
- Dry run by default; pass --apply to write.
- A run is updated only if its trace matches the stored record: same number of queries, same SQL
  text and ok flag in the same order, stored rows a prefix of the trace rows, and the same number
  of clarifying questions as the progress log. Anything else is reported and skipped.
- Only agent_sqls_json and clarifications_json change. Scores, answers and timestamps are untouched.
- Idempotent: re-running produces the same values.

Usage:
    .\venv\Scripts\python.exe scripts\backfill_eval_runs_from_traces.py --trials evals\results\<run>.trials.jsonl
    .\venv\Scripts\python.exe scripts\backfill_eval_runs_from_traces.py --trials evals\results\<run>.trials.jsonl --apply
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from evals.store import _cap_agent_sqls, _get_conn, get_eval_run  # noqa: E402


def read_trace(run_id: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]] | None:
    path = ROOT / "traces" / f"{run_id}.jsonl"
    if not path.exists():
        return None
    sqls: list[dict[str, Any]] = []
    clar: list[dict[str, Any]] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        ev = json.loads(line)
        et, p = ev.get("event_type"), ev.get("payload") or {}
        if et == "sql_executed":
            sqls.append(p)
        elif et == "clarification_requested":
            clar.append({"question": p.get("question"), "options": p.get("options") or []})
    return sqls, clar


def check(rec: dict[str, Any], sqls: list[dict[str, Any]], clar: list[dict[str, Any]]) -> str | None:
    """Return a reason the trace does not match the stored record, or None if it matches."""
    stored = rec.get("agent_sqls") or []
    if len(stored) != len(sqls):
        return f"query count differs (stored {len(stored)}, trace {len(sqls)})"
    for i, (s, t) in enumerate(zip(stored, sqls), 1):
        if (s.get("sql") or "") != (t.get("sql") or ""):
            return f"query {i}: SQL text differs"
        if bool(s.get("ok")) != bool(t.get("ok")):
            return f"query {i}: ok flag differs"
        s_rows = json.loads(json.dumps(s.get("rows") or [], default=str))
        t_rows = json.loads(json.dumps(list(t.get("rows") or [])[: len(s_rows)], default=str))
        if s_rows != t_rows:
            return f"query {i}: stored rows are not a prefix of trace rows"
    n_progress = sum(1 for p in rec.get("agent_progress") or [] if str(p).startswith("clarify:"))
    if n_progress != len(clar):
        return f"clarification count differs (progress {n_progress}, trace {len(clar)})"
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--trials", type=Path, required=True, help="A .trials.jsonl checkpoint listing the run_ids.")
    ap.add_argument("--apply", action="store_true", help="Write changes (default: dry run).")
    args = ap.parse_args()

    run_ids = [json.loads(l).get("run_id") for l in args.trials.read_text(encoding="utf-8").splitlines() if l.strip()]
    run_ids = [r for r in run_ids if r]
    conn: sqlite3.Connection = _get_conn()  # also applies the clarifications_json migration
    ok, skipped, unchanged = [], [], 0
    for rid in run_ids:
        rec = get_eval_run(rid)
        if rec is None:
            skipped.append((rid, "not in evals.db"))
            continue
        tr = read_trace(rid)
        if tr is None:
            skipped.append((rid, "no trace file"))
            continue
        sqls, clar = tr
        reason = check(rec, sqls, clar)
        if reason:
            skipped.append((rid, reason))
            continue
        new_sqls = json.dumps(_cap_agent_sqls(sqls), default=str)
        new_clar = json.dumps(clar, default=str)
        cur = conn.execute("SELECT agent_sqls_json, clarifications_json FROM eval_runs WHERE run_id = ?", (rid,)).fetchone()
        if cur == (new_sqls, new_clar):
            unchanged += 1
            continue
        ok.append(rid)
        if args.apply:
            conn.execute(
                "UPDATE eval_runs SET agent_sqls_json = ?, clarifications_json = ? WHERE run_id = ?",
                (new_sqls, new_clar, rid),
            )
    if args.apply:
        conn.commit()
    mode = "APPLIED" if args.apply else "DRY RUN"
    print(f"{mode}: {len(run_ids)} runs listed, {len(ok)} to update, {unchanged} already up to date, {len(skipped)} skipped")
    for rid, why in skipped:
        print(f"  skipped {rid}: {why}")
    return 1 if skipped else 0


if __name__ == "__main__":
    raise SystemExit(main())
