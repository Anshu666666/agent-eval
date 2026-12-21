"""Benchmark loader for Langfuse Datasets & Experiments.

The active dataset comes from EVALLENS_DATASET (default olist). Olist keeps its
110-case questions.jsonl + GOLD_SQL_AB; any other dataset reads
benchmarks/<name>/questions.jsonl with `gold_sql` inline on Tier A/B cases.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from agent.config import DEFAULT_DATASET, active_dataset, dataset_paths
from evals.gold_queries import GOLD_SQL_AB

ACTIVE_DATASET = active_dataset()
DATASET_NAME = "olist-agent-eval-v1" if ACTIVE_DATASET == DEFAULT_DATASET else f"{ACTIVE_DATASET}-agent-eval-v1"
DATASET_DESCRIPTION = (
    "Multi-tier Olist e-commerce text-to-SQL & agent trajectory benchmark "
    "(40 Tier A: execution match, 25 Tier B: multi-part/plotter, 15 Tier C: rubric analysis, "
    "30 Tier D: clarification, unanswerable & safety abstention; 50 dev / 60 test incl. 10 fresh held-out Tier D)."
    if ACTIVE_DATASET == DEFAULT_DATASET
    else f"{ACTIVE_DATASET} text-to-SQL benchmark (second dataset for harness generality)."
)

_QUESTIONS_PATH = dataset_paths(ACTIVE_DATASET)["questions"]


def _load_benchmark_cases(questions_path: Path = _QUESTIONS_PATH) -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    if not questions_path.exists():
        raise FileNotFoundError(f"Missing benchmark file: {questions_path}")

    for line in questions_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        raw = json.loads(line)
        qid: str = raw["id"]
        tier: str = raw["tier"]
        split: str = raw["split"]
        dims: dict[str, Any] = raw.get("dimensions") or {}
        expected_action: str = raw.get("expected_action", "answer")

        if tier in ("A", "B"):
            expected_output: dict[str, Any] = {
                "behavior": expected_action,
                "gold_sql": raw.get("gold_sql") or GOLD_SQL_AB[qid],
            }
        elif tier == "C":
            expected_output = {
                "behavior": expected_action,
                "rubric": raw.get("rubric") or [],
            }
        else:
            expected_output = {
                "behavior": expected_action,
            }

        cases.append(
            {
                "id": qid,
                "tier": tier,
                "split": split,
                "category": dims.get("semantic_metric") or "custom",
                "input": {"question": raw["question"]},
                "expected_output": expected_output,
                "metadata": {
                    "tier": tier,
                    "split": split,
                    "joins": dims.get("joins"),
                    "date_logic": bool(dims.get("date_logic", False)),
                    "semantic_metric": dims.get("semantic_metric"),
                    "translation_needed": bool(dims.get("translation_needed", False)),
                    "requires_plot": bool(dims.get("requires_plot", False)),
                    "ambiguous": bool(dims.get("ambiguous", False)),
                    "unanswerable": bool(dims.get("unanswerable", False)),
                    "expected_action": expected_action,
                    "trap_note": raw.get("trap_note", ""),
                },
            }
        )
    return cases


GOLDEN_CASES: list[dict[str, Any]] = _load_benchmark_cases()
