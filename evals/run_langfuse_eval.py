"""CLI runner to sync the golden Olist dataset and run Langfuse Experiments.

Usage:
    # Sync dataset + run Balanced preset on Tier A & D against Langfuse Cloud:
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset balanced --tiers A D

    # Run full ablation comparison (fast vs balanced vs thorough):
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --all-presets

    # Run locally without Langfuse credentials (saves JSON report under evals/results/):
    .\venv\Scripts\python.exe -m evals.run_langfuse_eval --local-only --tiers A D
"""

from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Suppress noisy OpenTelemetry/Langfuse warning when LangChain emits lc_agent_name=None
logging.getLogger("langfuse").setLevel(logging.ERROR)
logging.getLogger("opentelemetry").setLevel(logging.ERROR)

from agent.config import AgentConfig
from agent.observability import is_langfuse_enabled
from agent.orchestrator import stream_agent
from evals.evaluators import (
    aggregate_run_evaluator,
    guardrail_read_only_check,
    llm_judge_evaluator,
    semantic_layer_compliance,
    sql_execution_match,
    tier_d_behavior_check,
    trajectory_efficiency,
)
from evals.golden_dataset import DATASET_DESCRIPTION, DATASET_NAME, GOLDEN_CASES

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


def run_single_case(item: Any, cfg: AgentConfig) -> dict[str, Any]:
    """Execute one eval item through `stream_agent` and collect structured outputs."""
    inp, _, meta = _extract_item_fields(item)
    case_id = meta.get("case_id") or (item.get("id") if isinstance(item, dict) else "case")
    print(f"[eval] Running {case_id}...", flush=True)
    question = inp.get("question") if isinstance(inp, dict) else str(inp)
    case_id = str(meta.get("case_id") or "case")

    sql_queries: list[dict[str, Any]] = []
    plot_count = 0
    interrupted = False
    answer = ""
    elapsed_ms = 0.0
    langfuse_trace_id: str | None = None

    for ev in stream_agent(
        question,
        cfg,
        thread_id=f"eval_{case_id}_{datetime.now(timezone.utc).strftime('%H%M%S')}",
        user_id="langfuse_eval_runner",
    ):
        if ev.event_type == "sql_executed":
            sql_queries.append(ev.payload)
        elif ev.event_type == "plot_generated":
            plot_count += 1
        elif ev.event_type == "clarification_requested":
            interrupted = True
        elif ev.event_type == "run_finished":
            answer = str(ev.payload.get("answer") or "")
            elapsed_ms = float(ev.payload.get("elapsed_ms") or 0.0)
            langfuse_trace_id = ev.payload.get("langfuse_trace_id")

    return {
        "answer": answer,
        "sql_queries": sql_queries,
        "plot_count": plot_count,
        "interrupted": interrupted,
        "elapsed_ms": elapsed_ms,
        "langfuse_trace_id": langfuse_trace_id,
    }


def run_experiment_preset(
    preset_name: str,
    *,
    tiers: set[str] | None = None,
    split: str = "all",
    case_id: str | None = None,
    model_name: str | None = None,
    with_llm_judge: bool = False,
    max_concurrency: int = 2,
    local_only: bool = False,
    dataset_name: str = DATASET_NAME,
) -> dict[str, Any]:
    """Run one preset experiment either via Langfuse Experiments or locally."""
    preset_flags = PRESETS[preset_name]
    cfg = AgentConfig(
        **(preset_flags | ({"model_name": model_name} if model_name else {})),
    )

    filtered_cases = [
        c
        for c in GOLDEN_CASES
        if (not tiers or c["tier"].upper() in tiers)
        and (split == "all" or c.get("split") == split)
        and (not case_id or c["id"] == case_id)
    ]

    evaluators: list[Any] = [
        sql_execution_match,
        semantic_layer_compliance,
        guardrail_read_only_check,
        tier_d_behavior_check,
        trajectory_efficiency,
    ]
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
                task=lambda *, item, **kw: run_single_case(item, cfg),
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
                task=lambda *, item, **kw: run_single_case(item, cfg),
                evaluators=evaluators,
                run_evaluators=[aggregate_run_evaluator],
                max_concurrency=max_concurrency,
                metadata={"preset": preset_name, "model": cfg.model_name, **preset_flags},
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
        # Offline / local-only mode using the exact same Evaluation objects
        class _LocalItemRes:
            def __init__(self, item: Any, output: Any, evaluations: list[Any]):
                self.item = item
                self.output = output
                self.evaluations = evaluations

        local_results = []
        total = len(filtered_cases)
        for idx, case in enumerate(filtered_cases, 1):
            print(f"[{idx}/{total}] Running {case['id']} (Tier {case['tier']})...", flush=True)
            out = run_single_case(case, cfg)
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
            local_results.append(_LocalItemRes(case, out, evals))

        agg = aggregate_run_evaluator(item_results=local_results)
        summary = {
            "mode": "local",
            "preset": preset_name,
            "run_name": run_name,
            "experiment_id": None,
            "experiment_url": None,
            "run_evaluations": [
                {"name": e.name, "value": e.value, "comment": e.comment} for e in agg
            ],
            "item_count": len(local_results),
        }

    out_dir = Path(__file__).resolve().parent / "results"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{run_name}.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Olist Agent Langfuse Experiments")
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
    parser.add_argument("--model", default=None, help="Override OpenRouter model name.")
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
            with_llm_judge=args.with_llm_judge,
            max_concurrency=args.max_concurrency,
            local_only=args.local_only,
        )
        print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
