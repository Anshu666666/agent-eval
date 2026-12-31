r"""CLI runner to sync a benchmark dataset and run Langfuse Experiments or local evals.

Usage:
    # Sync dataset + run Balanced preset on Tier A & D against Langfuse Cloud:
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset balanced --tiers A D

    # Run full ablation comparison (fast vs balanced vs thorough):
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --all-presets

    # Run locally without Langfuse credentials (saves JSON report under evals/results/):
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --local-only --tiers A D

    # Repeated trials for pass@k, and a second dataset (TPC-H):
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --local-only --split dev --repeat 3
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --local-only --dataset tpch --split all
"""

from __future__ import annotations

import argparse
import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
import os
import sys
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any

# `--dataset` must be applied before agent/evals modules resolve their paths at import time.
for _i, _arg in enumerate(sys.argv):
    if _arg == "--dataset" and _i + 1 < len(sys.argv):
        os.environ["EVALLENS_DATASET"] = sys.argv[_i + 1]
    elif _arg.startswith("--dataset="):
        os.environ["EVALLENS_DATASET"] = _arg.split("=", 1)[1]

# Suppress noisy OpenTelemetry/Langfuse warning when LangChain emits lc_agent_name=None
logging.getLogger("langfuse").setLevel(logging.ERROR)
logging.getLogger("opentelemetry").setLevel(logging.ERROR)

from langfuse import Evaluation

from agent.config import AgentConfig
from agent.observability import is_langfuse_enabled
from agent.orchestrator import stream_agent
from evals.evaluators import (
    ITEM_EVALUATORS,
    answer_value_match,
    format_clarifications,
    _execute_gold_sql,
    aggregate_run_evaluator,
    guardrail_read_only_check,
    llm_judge_evaluator,
    semantic_layer_compliance,
    sql_execution_match,
    tier_d_behavior_check,
    trajectory_efficiency,
)
from evals.golden_dataset import DATASET_DESCRIPTION, DATASET_NAME, GOLDEN_CASES
from evals.store import (
    finish_eval_run,
    terminal_eval_status,
    record_eval_run_start,
    update_eval_run_gold,
)

PRESETS: dict[str, dict[str, bool]] = {
    "fast": {
        "enable_critic": False,
        "enable_semantic_layer": True,
        "enable_clarification": True,
        "enable_memory": False,
    },
    "balanced": {
        "enable_critic": False,
        "enable_semantic_layer": True,
        "enable_clarification": True,
        "enable_memory": False,
    },
    "thorough": {
        "enable_critic": True,
        "enable_semantic_layer": True,
        "enable_clarification": True,
        "enable_memory": False,
    },
}


def _extract_item_fields(item: Any) -> tuple[Any, Any, dict[str, Any]]:
    if isinstance(item, dict):
        return item.get("input"), item.get("expected_output"), item.get("metadata") or {}
    return getattr(item, "input", None), getattr(item, "expected_output", None), getattr(item, "metadata", None) or {}


def sync_golden_dataset(
    *,
    dataset_name: str = DATASET_NAME,
    cases: list[dict[str, Any]] = GOLDEN_CASES,
) -> Any:
    """Create the Langfuse dataset if missing and upsert all golden benchmark items."""
    from langfuse import get_client

    client = get_client()
    try:
        client.get_dataset(dataset_name)
    except Exception:
        client.create_dataset(
            name=dataset_name,
            description=DATASET_DESCRIPTION,
            metadata={"domain": "olist_duckdb", "agent_version": "agent-v1"},
        )

    for case in cases:
        client.create_dataset_item(
            id=f"olist_eval_{case['id']}",
            dataset_name=dataset_name,
            input=case["input"],
            expected_output=case["expected_output"],
            metadata={
                **(case.get("metadata") or {}),
                "case_id": case["id"],
                "category": case.get("category"),
            },
        )
    client.flush()
    return client.get_dataset(dataset_name)


def run_single_case(
    item: Any, cfg: AgentConfig, *, preset_name: str = "fast", label: str | None = None
) -> dict[str, Any]:
    """Execute one eval item through `stream_agent`, persist to evals.db, and return structured outputs.

    Prints one line per agent step (tool call, SQL result, clarification) so a long
    run shows where it is and a stall or failure is visible as it happens."""
    inp, exp, meta = _extract_item_fields(item)
    exp_dict = exp if isinstance(exp, dict) else {}
    case_id = str(meta.get("case_id") or (item.get("id") if isinstance(item, dict) else "case"))
    tier = str(meta.get("tier") or (item.get("tier") if isinstance(item, dict) else "A"))
    split = meta.get("split") or (item.get("split") if isinstance(item, dict) else None)
    tag = label or case_id
    started = time.monotonic()

    def _step(msg: str) -> None:
        print(f"  [{tag} {time.monotonic() - started:5.0f}s] {msg}", flush=True)

    if label is None:  # the local batch loop prints its own numbered "Running" line
        print(f"[eval] Running {tag}...", flush=True)
    question = inp.get("question") if isinstance(inp, dict) else str(inp)

    run_id = f"run_{uuid.uuid4().hex[:12]}"
    thread_id = f"eval_{case_id}_{uuid.uuid4().hex[:6]}"
    record_eval_run_start(
        run_id=run_id,
        case_id=case_id,
        tier=tier,
        split=split,
        preset=preset_name,
        model_name=cfg.model_name,
        agent_version=cfg.version,
        thread_id=thread_id,
        source="cli",
        config=cfg,
    )

    gold_sql = exp_dict.get("gold_sql")
    if gold_sql:
        try:
            gold_rows = _execute_gold_sql(gold_sql, cfg.db_path)
            update_eval_run_gold(run_id=run_id, gold_sql=gold_sql, gold_rows=gold_rows, config=cfg)
        except Exception:
            update_eval_run_gold(run_id=run_id, gold_sql=gold_sql, gold_rows=[], config=cfg)

    sql_queries: list[dict[str, Any]] = []
    agent_progress: list[str] = []
    tool_calls = 0
    plot_count = 0
    interrupted = False
    clarifications: list[dict[str, Any]] = []
    answer = ""
    elapsed_ms = 0.0
    langfuse_trace_id: str | None = None
    run_status = "done"
    warnings: list[dict[str, Any]] = []

    try:
        for ev in stream_agent(
            question,
            cfg,
            thread_id=thread_id,
            user_id="langfuse_eval_runner",
            run_id=run_id,
        ):
            p = ev.payload or {}
            if ev.event_type == "sql_executed":
                sql_queries.append(p)
                if p.get("ok", True) and not p.get("error"):
                    _step(f"sql #{len(sql_queries)} ok, {p.get('row_count', '?')} rows")
                else:
                    _step(f"sql #{len(sql_queries)} FAILED: {str(p.get('error'))[:120]}")
            elif ev.event_type == "tool_call_started":
                tool_calls += 1
                agent_progress.append(f"{ev.actor}: {p.get('tool')}" if p.get("tool") else ev.actor)
                _step(f"step {tool_calls}: {ev.actor} -> {p.get('tool') or '?'}")
            elif ev.event_type == "plot_generated":
                plot_count += 1
                agent_progress.append(f"{ev.actor}: create_plotly_chart")
                _step("chart generated")
            elif ev.event_type == "clarification_requested":
                interrupted = True
                clarifications.append({"question": p.get("question"), "options": p.get("options") or []})
                agent_progress.append(f"clarify: {p.get('question')}")
                _step(f"asked to clarify: {str(p.get('question'))[:120]}")
            elif ev.event_type == "run_finished":
                answer = str(p.get("answer") or "")
                elapsed_ms = float(p.get("elapsed_ms") or 0.0)
                langfuse_trace_id = p.get("langfuse_trace_id")
                run_status = str(p.get("status") or run_status)
            elif ev.event_type == "run_warning":
                warnings.append(p)
                agent_progress.append(f"WARNING {p.get('kind')}: {p.get('message')}")
                print(f"[eval] WARNING {case_id} {p.get('kind')}: {p.get('message')}", flush=True)
    except Exception as exc:
        finish_eval_run(
            run_id=run_id,
            status="error",
            latency_seconds=round(elapsed_ms / 1000.0, 2) if elapsed_ms else None,
            sql_count=len(sql_queries),
            tool_calls=tool_calls,
            agent_progress=agent_progress,
            agent_sqls=sql_queries,
            final_answer=answer,
            error_message=str(exc),
            clarifications=clarifications,
            config=cfg,
        )
        raise

    return {
        "run_id": run_id,
        "thread_id": thread_id,
        "answer": answer,
        "sql_queries": sql_queries,
        "agent_progress": agent_progress,
        "tool_calls": tool_calls,
        "plot_count": plot_count,
        "interrupted": interrupted,
        "clarifications": clarifications,
        "clarification": format_clarifications(clarifications),
        "elapsed_ms": elapsed_ms,
        "langfuse_trace_id": langfuse_trace_id,
        "run_status": run_status,
        "warnings": warnings,
    }


class _RowItemResult:
    """Adapter so aggregate_run_evaluator can read saved trial rows (incl. resumed ones)."""

    def __init__(self, row: dict[str, Any]):
        self.evaluations = [
            Evaluation(name=k, value=v, comment="", data_type="NUMERIC")
            for k, v in (row.get("scores") or {}).items()
            if isinstance(v, (int, float, bool))
        ]


def append_checkpoint_line(path: Path, obj: dict[str, Any]) -> None:
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(obj, default=str) + "\n")
        fh.flush()
        os.fsync(fh.fileno())  # survive a power loss / OS crash, not just a process crash


def load_trial_checkpoint(path: Path) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """Read a .trials.jsonl checkpoint: (trial rows, meta header or None).

    A half-written last line (process killed mid-write) is ignored.
    """
    if not path.exists():
        return [], None
    rows: list[dict[str, Any]] = []
    meta: dict[str, Any] | None = None
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue
        if "_meta" in obj:
            meta = obj["_meta"]
        else:
            rows.append(obj)
    # Keep the newest row per (case, trial): a crashed trial that was retried is superseded.
    latest: dict[tuple[str, int], dict[str, Any]] = {}
    for r in rows:
        latest[(r["case_id"], int(r["trial"]))] = r
    return list(latest.values()), meta


def run_experiment_preset(
    preset_name: str,
    *,
    tiers: set[str] | None = None,
    split: str = "all",
    case_id: str | None = None,
    model_name: str | None = None,
    reasoning: str | None = None,
    repeat: int = 1,
    workers: int = 1,
    resume: str | None = None,
    dry_run: bool = False,
    max_consecutive_failures: int = 3,
    write_guard: bool | None = None,
    cite_result_values: bool | None = None,
    full_handoff: bool | None = None,
    max_sql_calls: int | None = None,
    max_run_seconds: float | None = None,
    with_llm_judge: bool = False,
    max_concurrency: int = 2,
    local_only: bool = False,
    dataset_name: str = DATASET_NAME,
) -> dict[str, Any]:
    """Run one preset experiment either via Langfuse Experiments or locally."""
    preset_flags = PRESETS[preset_name]
    cfg = AgentConfig(
        **(
            preset_flags
            | ({"model_name": model_name} if model_name else {})
            | ({"reasoning": reasoning} if reasoning is not None else {})
            | ({"write_guard": write_guard} if write_guard is not None else {})
            | ({"cite_result_values": cite_result_values} if cite_result_values is not None else {})
            | ({"full_handoff": full_handoff} if full_handoff is not None else {})
            | ({"max_sql_calls": max_sql_calls} if max_sql_calls is not None else {})
            | ({"max_run_seconds": max_run_seconds} if max_run_seconds is not None else {})
        ),
    )
    if (repeat > 1 or workers > 1 or resume) and not local_only:
        raise ValueError("--repeat, --workers and --resume are only supported with --local-only.")

    filtered_cases = [
        c
        for c in GOLDEN_CASES
        if (not tiers or c["tier"].upper() in tiers)
        and (split == "all" or c.get("split") == split)
        and (not case_id or c["id"] == case_id)
    ]

    evaluators: list[Any] = list(ITEM_EVALUATORS)
    if with_llm_judge:
        evaluators.append(llm_judge_evaluator)

    run_name = f"agent-v1-{preset_name}-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}"

    if not local_only and is_langfuse_enabled():
        from langfuse import get_client

        dataset = sync_golden_dataset(dataset_name=dataset_name, cases=GOLDEN_CASES)
        if tiers or split != "all" or case_id:
            selected_items = [
                it
                for it in dataset.items
                if (not tiers or (getattr(it, "metadata", None) or {}).get("tier", "").upper() in tiers)
                and (split == "all" or (getattr(it, "metadata", None) or {}).get("split") == split)
                and (not case_id or (getattr(it, "metadata", None) or {}).get("case_id") == case_id)
            ]
            result = get_client().run_experiment(
                name=f"olist-{preset_name}",
                run_name=run_name,
                description=f"Olist agent-v1 ablation preset={preset_name}, split={split}, case_id={case_id}",
                data=selected_items,
                task=lambda *, item, **kw: run_single_case(item, cfg, preset_name=preset_name),
                evaluators=evaluators,
                run_evaluators=[aggregate_run_evaluator],
                max_concurrency=max_concurrency,
                metadata={"preset": preset_name, "model": cfg.model_name, **preset_flags},
            )
        else:
            result = dataset.run_experiment(
                name=f"olist-{preset_name}",
                run_name=run_name,
                description=f"Olist agent-v1 ablation preset={preset_name}",
                task=lambda *, item, **kw: run_single_case(item, cfg, preset_name=preset_name),
                evaluators=evaluators,
                run_evaluators=[aggregate_run_evaluator],
                max_concurrency=max_concurrency,
                metadata={"preset": preset_name, "model": cfg.model_name, **preset_flags},
            )

        for ir in result.item_results:
            out = getattr(ir, "output", None)
            if isinstance(out, dict) and out.get("run_id"):
                evals_list = [
                    {"name": e.name, "value": e.value, "comment": e.comment}
                    for e in (getattr(ir, "evaluations", None) or [])
                ]
                term_status, term_err = terminal_eval_status(out)
                finish_eval_run(
                    run_id=out["run_id"],
                    status=term_status,
                    error_message=term_err,
                    latency_seconds=round(float(out.get("elapsed_ms") or 0.0) / 1000.0, 2),
                    sql_count=len(out.get("sql_queries") or []),
                    tool_calls=int(out.get("tool_calls") or 0),
                    scores=evals_list,
                    agent_progress=out.get("agent_progress") or [],
                    agent_sqls=out.get("sql_queries") or [],
                    final_answer=str(out.get("answer") or ""),
                    clarifications=out.get("clarifications") or [],
                    config=cfg,
                )

        get_client().flush()
        summary = {
            "mode": "langfuse",
            "preset": preset_name,
            "run_name": result.run_name,
            "experiment_id": result.experiment_id,
            "experiment_url": result.experiment_url,
            "run_evaluations": [
                {"name": e.name, "value": e.value, "comment": e.comment}
                for e in result.run_evaluations
            ],
            "item_count": len(result.item_results),
        }
    else:
        # Offline / local-only mode using the exact same Evaluation objects.
        # Every finished trial is appended to <run_name>.trials.jsonl immediately, so a run
        # can be stopped at any point and continued with --resume <that file>.
        out_dir = Path(__file__).resolve().parent / "results"
        out_dir.mkdir(parents=True, exist_ok=True)
        meta = {
            "preset": preset_name,
            "model": cfg.model_name,
            "reasoning": cfg.reasoning or "default",
            "max_tokens": cfg.max_tokens,
            "dataset": os.getenv("EVALLENS_DATASET") or "olist",
            "split": split,
            "tiers": sorted(tiers) if tiers else None,
            "case_id": case_id,
            "repeat": repeat,
            # Prompt and budget settings (recorded from 2026-12-23; an earlier checkpoint lacks
            # them, so it cannot be resumed by this version, which is intended).
            "write_guard": cfg.write_guard,
            "cite_result_values": cfg.cite_result_values,
            "max_sql_calls": cfg.max_sql_calls,
            "max_run_seconds": cfg.max_run_seconds,
            # Recorded only when on (added 2026-12-31), so checkpoints made before it still resume.
            **({"full_handoff": True} if cfg.full_handoff else {}),
        }
        if resume:
            ckpt_path = Path(resume)
            if not ckpt_path.exists():
                raise FileNotFoundError(f"--resume checkpoint not found: {ckpt_path}")
            run_name = ckpt_path.name.removesuffix(".trials.jsonl")
        else:
            ckpt_path = out_dir / f"{run_name}.trials.jsonl"
        prior_rows, prior_meta = load_trial_checkpoint(ckpt_path)
        if prior_meta is not None and prior_meta != meta:
            raise ValueError(
                "Checkpoint settings differ from this run; refusing to mix them.\n"
                f"checkpoint: {prior_meta}\nthis run:   {meta}"
            )
        if prior_meta is None and not dry_run:
            append_checkpoint_line(ckpt_path, {"_meta": meta})

        done = {(r["case_id"], r["trial"]) for r in prior_rows if r.get("status") != "crashed"}
        item_rows: list[dict[str, Any]] = [r for r in prior_rows if r.get("status") != "crashed"]
        schedule = [
            (case, trial)
            for trial in range(1, repeat + 1)
            for case in filtered_cases
            if (case["id"], trial) not in done
        ]
        total = len(schedule) + len(done)
        print(
            f"[eval] checkpoint {ckpt_path.name}: {len(done)} trial(s) already done, "
            f"{len(schedule)} to run with {workers} worker(s).",
            flush=True,
        )
        if dry_run:
            remaining = sorted({c["id"] for c, _ in schedule})
            print(f"[eval] dry run: would run {len(schedule)} trial(s) over {len(remaining)} case(s); nothing executed.")
            return {"mode": "dry_run", "checkpoint": ckpt_path.name, "done": len(done),
                    "to_run": len(schedule), "first": [f"{c['id']}#t{t}" for c, t in schedule[:5]]}
        counter = {"n": len(done), "finished": len(done), "failed_in_a_row": 0, "crashed": 0, "passed": 0}
        rows_lock = threading.Lock()
        # Stop early when trials keep failing (e.g. the provider's daily cap): every later
        # trial would crash too, and crashed trials are retried on --resume anyway.
        stop = threading.Event()
        run_t0 = time.monotonic()

        def _note_finished(case_id: str, trial: int, failed: bool, line: str) -> None:
            with rows_lock:
                counter["finished"] += 1
                counter["failed_in_a_row"] = counter["failed_in_a_row"] + 1 if failed else 0
                n_fin, n_row = counter["finished"], counter["failed_in_a_row"]
                mins = (time.monotonic() - run_t0) / 60
            print(f"[done {n_fin}/{total} | {mins:.1f} min | crashed {counter['crashed']}] "
                  f"{case_id} t{trial}: {line}", flush=True)
            if max_consecutive_failures and n_row >= max_consecutive_failures and not stop.is_set():
                stop.set()
                print(f"[eval] STOPPING: {n_row} trials failed in a row (last: {line}). "
                      f"Finished trials are saved; resume later with --resume {ckpt_path}", flush=True)

        def _run_one(case: dict[str, Any], trial: int) -> None:
            if stop.is_set():
                return  # not recorded, so --resume schedules it again
            with rows_lock:
                counter["n"] += 1
                idx = counter["n"]
            label = f"{case['id']} t{trial}"
            print(f"[{idx}/{total}] Running {label} (Tier {case['tier']}, trial {trial}/{repeat})...", flush=True)
            try:
                out = run_single_case(case, cfg, preset_name=preset_name, label=label)
            except Exception as exc:  # keep long batches alive; the failure is recorded
                # Keep where it failed, not just the message: a bare "Expecting value" hid
                # that every crash came from one code path.
                tb = traceback.format_exc()
                print(f"[eval] {label} traceback (last frames):\n{tb[-2500:]}", flush=True)
                row = {"case_id": case["id"], "tier": case["tier"], "split": case.get("split"),
                       "trial": trial, "status": "crashed", "error": str(exc)[:500],
                       "traceback_tail": tb[-1500:], "scores": {}}
                with rows_lock:
                    counter["crashed"] += 1
                    item_rows.append(row)
                    append_checkpoint_line(ckpt_path, row)
                _note_finished(case["id"], trial, True, f"CRASHED: {str(exc)[:200]}")
                return
            evals: list[Any] = []
            for fn in evaluators:
                res = fn(
                    input=case["input"],
                    output=out,
                    expected_output=case["expected_output"],
                    metadata=case.get("metadata"),
                )
                if isinstance(res, list):
                    evals.extend(res)
                else:
                    evals.append(res)
            term_status, term_err = terminal_eval_status(out)
            if term_err:
                print(f"[eval] {case['id']} -> {term_err}", flush=True)
            finish_eval_run(
                run_id=out["run_id"],
                status=term_status,
                error_message=term_err,
                latency_seconds=round(float(out.get("elapsed_ms") or 0.0) / 1000.0, 2),
                sql_count=len(out.get("sql_queries") or []),
                tool_calls=int(out.get("tool_calls") or 0),
                scores=[{"name": e.name, "value": e.value, "comment": e.comment} for e in evals],
                agent_progress=out.get("agent_progress") or [],
                agent_sqls=out.get("sql_queries") or [],
                final_answer=str(out.get("answer") or ""),
                clarifications=out.get("clarifications") or [],
                config=cfg,
            )
            row = {
                "case_id": case["id"], "tier": case["tier"], "split": case.get("split"), "trial": trial,
                "run_id": out["run_id"], "status": term_status, "error": term_err,
                "run_status": out.get("run_status"),
                "latency_s": round(float(out.get("elapsed_ms") or 0.0) / 1000.0, 2),
                "sql_count": len(out.get("sql_queries") or []),
                "scores": {e.name: e.value for e in evals},
            }
            with rows_lock:
                item_rows.append(row)
                append_checkpoint_line(ckpt_path, row)
            score_txt = " ".join(
                f"{k}={v:.2f}" if isinstance(v, (int, float)) else f"{k}={v}" for k, v in row["scores"].items()
            )
            # A budget stop is the agent's own outcome (graded as a fail), not a provider failure,
            # so it does not count toward stopping the batch.
            _note_finished(
                case["id"], trial, term_status == "error" and out.get("run_status") != "budget_exceeded",
                f"{term_status} in {row['latency_s']:.0f}s, {row['sql_count']} sql | {score_txt}"
                + (f" | {term_err}" if term_err else ""),
            )

        if workers <= 1:
            for case, trial in schedule:
                _run_one(case, trial)
        else:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                futures = [pool.submit(_run_one, case, trial) for case, trial in schedule]
                for fut in as_completed(futures):
                    fut.result()

        item_rows.sort(key=lambda r: (r["trial"], r["case_id"]))
        agg = aggregate_run_evaluator(item_results=[_RowItemResult(r) for r in item_rows if r.get("scores")])
        summary = {
            "mode": "local",
            "preset": preset_name,
            "run_name": run_name,
            "experiment_id": None,
            "experiment_url": None,
            "run_evaluations": [
                {"name": e.name, "value": e.value, "comment": e.comment} for e in agg
            ],
            "item_count": len(item_rows),
            "model": cfg.model_name,
            "reasoning": cfg.reasoning or "default",
            "repeat": repeat,
            "split": split,
            "workers": workers,
            "stopped_early": stop.is_set(),
            "checkpoint": ckpt_path.name,
            "items": item_rows,
        }

    out_dir = Path(__file__).resolve().parent / "results"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{run_name}.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Run EvalLens agent experiments (Langfuse or local)")
    parser.add_argument(
        "--preset",
        choices=sorted(PRESETS.keys()),
        default="fast",
        help="Ablation preset to evaluate (default: fast).",
    )
    parser.add_argument(
        "--all-presets",
        action="store_true",
        help="Run fast, balanced, and thorough presets for ablation comparison.",
    )
    parser.add_argument(
        "--tiers",
        nargs="*",
        default=None,
        help="Optional subset of tiers to run (e.g. A B C D).",
    )
    parser.add_argument(
        "--split",
        choices=["dev", "test", "all"],
        default="dev",
        help="Dataset split to evaluate (default: dev).",
    )
    parser.add_argument(
        "--case-id",
        default=None,
        help="Optional single case ID to run (e.g. olist-017).",
    )
    parser.add_argument(
        "--dataset",
        default=None,
        help="Dataset name (default: env EVALLENS_DATASET or olist). Must be set before imports; "
        "use `python -m evals.run_langfuse_eval --dataset tpch ...`.",
    )
    parser.add_argument("--model", default=None, help="Override OpenRouter model name.")
    parser.add_argument(
        "--reasoning",
        choices=["default", "off", "low", "medium", "high"],
        default=None,
        help="OpenRouter reasoning control (default: env OLLIST_REASONING or provider default).",
    )
    parser.add_argument("--repeat", type=int, default=1, help="Trials per case (local-only), for pass@k.")
    parser.add_argument(
        "--workers",
        type=int,
        default=1,
        help="Trials run concurrently (local-only). Runs are network-bound, so threads help; "
        "keep it modest (2-4) to stay under OpenRouter rate limits.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Print what would run (local-only) and exit.")
    parser.add_argument(
        "--resume",
        default=None,
        help="Continue a stopped local run from its evals/results/<run>.trials.jsonl checkpoint. "
        "Pass the same preset/split/tiers/repeat flags as the original run.",
    )
    parser.add_argument(
        "--max-consecutive-failures",
        type=int,
        default=3,
        help="Stop a local run after this many trials crash or error in a row (0 = never). "
        "Saved trials are kept; continue with --resume.",
    )
    parser.add_argument(
        "--write-guard",
        choices=["on", "off"],
        default=None,
        help="Orchestrator read-only rules (default: env OLLIST_WRITE_GUARD, on). The 2026-12-20 "
        "dev baseline and the critic ablation ran with it off.",
    )
    parser.add_argument(
        "--cite-result-values",
        choices=["on", "off"],
        default=None,
        help="Final-answer rule against retyping result numbers (default: env OLLIST_CITE_VALUES, off).",
    )
    parser.add_argument(
        "--full-handoff",
        choices=["on", "off"],
        default=None,
        help="sql_writer copies result rows into its reply for the orchestrator (default: env OLLIST_FULL_HANDOFF, off).",
    )
    parser.add_argument(
        "--max-sql-calls",
        type=int,
        default=None,
        help="Stop a run after this many SQL calls; graded as a fail (default: env OLLIST_MAX_SQL_CALLS, 0 = none).",
    )
    parser.add_argument(
        "--max-run-seconds",
        type=float,
        default=None,
        help="Stop a run after this many seconds; graded as a fail (default: env OLLIST_MAX_RUN_SECONDS, 0 = none).",
    )
    parser.add_argument("--with-llm-judge", action="store_true", help="Enable LLM-as-a-Judge evaluator.")
    parser.add_argument("--max-concurrency", type=int, default=2)
    parser.add_argument(
        "--local-only",
        action="store_true",
        help="Skip Langfuse upload and run evaluators locally.",
    )
    args = parser.parse_args()

    tiers = {t.upper() for t in args.tiers} if args.tiers else None
    target_presets = ["fast", "balanced", "thorough"] if args.all_presets else [args.preset]

    for p in target_presets:
        res = run_experiment_preset(
            p,
            tiers=tiers,
            split="all" if args.case_id else args.split,
            case_id=args.case_id,
            model_name=args.model,
            reasoning=(None if args.reasoning is None else ("" if args.reasoning == "default" else args.reasoning)),
            repeat=args.repeat,
            workers=args.workers,
            resume=args.resume,
            dry_run=args.dry_run,
            max_consecutive_failures=args.max_consecutive_failures,
            write_guard=None if args.write_guard is None else args.write_guard == "on",
            cite_result_values=None if args.cite_result_values is None else args.cite_result_values == "on",
            full_handoff=None if args.full_handoff is None else args.full_handoff == "on",
            max_sql_calls=args.max_sql_calls,
            max_run_seconds=args.max_run_seconds,
            with_llm_judge=args.with_llm_judge,
            max_concurrency=args.max_concurrency,
            local_only=args.local_only,
        )
        # Per-trial rows were already printed as they finished; keep the final dump short.
        print(json.dumps({k: v for k, v in res.items() if k != "items"}, indent=2))


if __name__ == "__main__":
    main()
