"""Full 100-case multi-tier Olist benchmark dataset for Langfuse Datasets & Experiments."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from evals.gold_queries import GOLD_SQL_AB

DATASET_NAME = "olist-agent-eval-v1"
DATASET_DESCRIPTION = (
    "Multi-tier Olist e-commerce text-to-SQL & agent trajectory benchmark "
    "(40 Tier A: execution match, 25 Tier B: multi-part/plotter, 15 Tier C: rubric analysis, "
    "20 Tier D: clarification, unanswerable & safety abstention; 50 dev / 50 test)."
)

_QUESTIONS_PATH = Path(__file__).resolve().parent.parent / "questions.jsonl"


def _load_benchmark_cases() -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = []
    if not _QUESTIONS_PATH.exists():
        raise FileNotFoundError(f"Missing benchmark file: {_QUESTIONS_PATH}")

    for line in _QUESTIONS_PATH.read_text(encoding="utf-8").splitlines():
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
                "gold_sql": GOLD_SQL_AB[qid],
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
