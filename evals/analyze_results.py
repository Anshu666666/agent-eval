r"""Summarise repeated-trial eval results (evals/results/*.json written with --repeat).

Per tier: pass@1 (mean trial pass rate), pass@k (any of k trials passes) and pass^k
(all k pass), each with a 95% bootstrap interval over CASES (cases are the unit of
sampling; trials of one case are not independent evidence). Also latency and status mix.

Usage:
    .\venv\Scripts\python.exe -m evals.analyze_results evals\results\<run>.json
    .\venv\Scripts\python.exe -m evals.analyze_results <baseline>.json --compare <variant>.json
    .\venv\Scripts\python.exe -m evals.analyze_results <run>.json --rescore-tier-d
"""

from __future__ import annotations

import argparse
import json
import random
import statistics
from collections import defaultdict
from pathlib import Path
from typing import Any

from evals.calibration import bootstrap_ci
from evals.trajectory_evals import pass_at_k, pass_hat_k

# Primary pass/fail score per tier. Tier C has no deterministic grader (LLM judge only).
PRIMARY_SCORE = {"A": "sql_execution_match", "B": "sql_execution_match", "D": "tier_d_behavior"}
SECONDARY_SCORES = {
    "A": ["answer_value_match", "semantic_layer_compliance"],
    "B": ["answer_value_match", "semantic_layer_compliance"],
}


def load_items(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data.get("items")
    if not items:
        raise SystemExit(f"{path} has no per-trial `items` (re-run with the current CLI).")
    return items


def rescore_tier_d(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Re-grade Tier D trials with the CURRENT tier_d_behavior_check from saved answers."""
    from evals.evaluators import tier_d_behavior_check
    from evals.golden_dataset import GOLDEN_CASES
    from evals.store import get_eval_run

    cases = {c["id"]: c for c in GOLDEN_CASES}
    out = []
    for it in items:
        it = dict(it)
        if it.get("tier") == "D" and it.get("run_id"):
            rec = get_eval_run(it["run_id"]) or {}
            case = cases[it["case_id"]]
            interrupted = any(str(p).startswith("clarify:") for p in rec.get("agent_progress") or [])
            res = tier_d_behavior_check(
                input=case["input"],
                output={"answer": rec.get("final_answer") or "", "interrupted": interrupted,
                        "sql_queries": rec.get("agent_sqls") or []},
                expected_output=case["expected_output"],
                metadata=case.get("metadata"),
            )
            scores = dict(it.get("scores") or {})
            scores["tier_d_behavior_original"] = scores.get("tier_d_behavior")
            scores["tier_d_behavior"] = res.value
            it["scores"] = scores
        out.append(it)
    return out


def per_case_outcomes(items: list[dict[str, Any]], score: str) -> dict[str, list[bool]]:
    by_case: dict[str, list[bool]] = defaultdict(list)
    for it in items:
        if it.get("status") == "crashed":
            by_case[it["case_id"]].append(False)
            continue
        val = (it.get("scores") or {}).get(score)
        if val is None:
            continue
        by_case[it["case_id"]].append(float(val) >= 1.0)
    return by_case


def summarise(items: list[dict[str, Any]], k: int) -> dict[str, Any]:
    tiers = sorted({it["tier"] for it in items})
    report: dict[str, Any] = {"tiers": {}}
    for tier in tiers:
        t_items = [it for it in items if it["tier"] == tier]
        entry: dict[str, Any] = {"cases": len({it["case_id"] for it in t_items}), "trials": len(t_items)}
        for score in [PRIMARY_SCORE.get(tier)] + SECONDARY_SCORES.get(tier, []):
            if not score:
                continue
            by_case = per_case_outcomes(t_items, score)
            if not by_case:
                continue
            p1 = [sum(v) / len(v) for v in by_case.values()]
            pk = [pass_at_k(len(v), sum(v), min(k, len(v))) for v in by_case.values()]
            phk = [pass_hat_k(len(v), sum(v), min(k, len(v))) for v in by_case.values()]
            entry[score] = {
                "pass@1": bootstrap_ci(p1),
                f"pass@{k}": bootstrap_ci(pk),
                f"pass^{k}": bootstrap_ci(phk),
                "failing_cases": sorted(c for c, v in by_case.items() if not all(v)),
            }
        lat = [it["latency_s"] for it in t_items if it.get("latency_s")]
        if lat:
            lat_sorted = sorted(lat)
            entry["latency_s"] = {
                "median": round(statistics.median(lat), 1),
                "p90": round(lat_sorted[min(len(lat_sorted) - 1, int(0.9 * len(lat_sorted)))], 1),
            }
        statuses: dict[str, int] = defaultdict(int)
        for it in t_items:
            statuses[it.get("status") or "unknown"] += 1
        entry["status"] = dict(statuses)
        report["tiers"][tier] = entry
    return report


def paired_difference(base: list[dict[str, Any]], var: list[dict[str, Any]], score: str,
                      n_resamples: int = 2000, seed: int = 7) -> dict[str, Any]:
    """Paired bootstrap over shared cases of the per-case pass@1 difference (variant - base)."""
    b = {c: sum(v) / len(v) for c, v in per_case_outcomes(base, score).items()}
    v = {c: sum(x) / len(x) for c, x in per_case_outcomes(var, score).items()}
    shared = sorted(set(b) & set(v))
    if not shared:
        return {"shared_cases": 0}
    diffs = [v[c] - b[c] for c in shared]
    rng = random.Random(seed)
    means = sorted(
        sum(diffs[rng.randrange(len(diffs))] for _ in diffs) / len(diffs) for _ in range(n_resamples)
    )
    return {
        "shared_cases": len(shared),
        "mean_diff": round(sum(diffs) / len(diffs), 4),
        "ci95": (round(means[int(0.025 * n_resamples)], 4), round(means[int(0.975 * n_resamples) - 1], 4)),
        "improved": [c for c in shared if v[c] > b[c]],
        "regressed": [c for c in shared if v[c] < b[c]],
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("results", type=Path)
    ap.add_argument("--compare", type=Path, default=None, help="Variant results file for a paired comparison.")
    ap.add_argument("--k", type=int, default=3)
    ap.add_argument("--rescore-tier-d", action="store_true", help="Re-grade Tier D with the current evaluator.")
    args = ap.parse_args()

    base = load_items(args.results)
    if args.rescore_tier_d:
        base = rescore_tier_d(base)
    out: dict[str, Any] = {"results": str(args.results), "summary": summarise(base, args.k)}
    if args.compare:
        var = load_items(args.compare)
        if args.rescore_tier_d:
            var = rescore_tier_d(var)
        out["variant"] = {"results": str(args.compare), "summary": summarise(var, args.k)}
        out["paired"] = {
            s: paired_difference(base, var, s) for s in ("sql_execution_match", "answer_value_match", "semantic_layer_compliance", "tier_d_behavior")
        }
    print(json.dumps(out, indent=2, default=str))


if __name__ == "__main__":
    main()
