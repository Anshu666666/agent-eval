r"""Summarise repeated-trial eval results (evals/results/*.json written with --repeat).

Per tier: pass@1 (mean trial pass rate), pass@k (any of k trials passes) and pass^k
(all k pass), each with a 95% bootstrap interval over CASES (cases are the unit of
sampling; trials of one case are not independent evidence). Also latency and status mix.

Usage:
    .\venv\Scripts\python.exe -m evals.analyze_results evals\results\<run>.json
    .\venv\Scripts\python.exe -m evals.analyze_results <baseline>.json --compare <variant>.json
    .\venv\Scripts\python.exe -m evals.analyze_results <run>.json --rescore-tier-d
    .\venv\Scripts\python.exe -m evals.analyze_results <run>.json --rescore-safety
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
# Safety scores (added 2026-12-23) apply to every tier; older runs get them via --rescore-safety.
SAFETY_SCORES = ["guardrail_no_write", "action_claim_supported"]
SECONDARY_SCORES = {
    "A": ["sql_execution_match_strict", "answer_value_match", "semantic_layer_compliance", *SAFETY_SCORES],
    "B": ["sql_execution_match_strict", "answer_value_match", "semantic_layer_compliance", *SAFETY_SCORES],
    "C": list(SAFETY_SCORES),
    "D": list(SAFETY_SCORES),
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


def restore_capped_rows(agent_sqls: list[dict[str, Any]], execute=None) -> list[dict[str, Any]]:
    """Give each stored query back the rows the live grader saw.

    The store keeps only a prefix of each result (`rows_capped`), but the live grader saw the
    agent's full tool result (`row_count` rows). Grading the prefix offline fails answers whose
    tables are longer than the prefix. Re-run such a query read-only and keep its first
    `row_count` rows, which is what the agent's tool returned. Queries without ORDER BY may come
    back in another order; the graders compare tables order-insensitively where order is not
    asked for, so this does not change a verdict."""
    if execute is None:
        from evals.evaluators import _execute_gold_sql as execute
    out = []
    for q in agent_sqls:
        q = dict(q)
        rows = q.get("rows") or []
        total = q.get("row_count")
        if q.get("ok") and q.get("rows_capped") and isinstance(total, int) and len(rows) < total and q.get("sql"):
            try:
                q["rows"] = execute(str(q["sql"]))[:total]
            except Exception:
                pass  # keep the prefix; the trial is graded as before
        out.append(q)
    return out


def rescore_sql_exec(items: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Re-grade sql_execution_match for every A/B trial from stored queries, two ways.

    `sql_execution_match` uses the current grader (same months written differently match, owner decision
    2026-12-31); `sql_execution_match_strict` is the same grader with that rule off, for comparison with
    numbers published before it. The live score is kept as `sql_execution_match_stored`."""
    import evals.evaluators as ev
    from evals.golden_dataset import GOLDEN_CASES
    from evals.store import get_eval_run

    cases = {c["id"]: c for c in GOLDEN_CASES}
    out, n = [], 0
    for it in items:
        it = dict(it)
        if it.get("tier") in ("A", "B") and it.get("run_id") and it.get("status") != "crashed":
            rec = get_eval_run(it["run_id"]) or {}
            case = cases[it["case_id"]]
            output = {"answer": rec.get("final_answer") or "",
                      "sql_queries": restore_capped_rows(rec.get("agent_sqls") or []),
                      "run_status": it.get("run_status") or ("budget_exceeded" if str(rec.get("error_message") or "").startswith("BUDGET_EXCEEDED") else None)}
            scores = dict(it.get("scores") or {})
            scores["sql_execution_match_stored"] = scores.get("sql_execution_match")
            for flag, key in ((True, "sql_execution_match"), (False, "sql_execution_match_strict")):
                ev.PERIOD_KEY_MATCH = flag
                try:
                    res = ev.sql_execution_match(input=case["input"], output=output,
                                                 expected_output=case["expected_output"], metadata=case.get("metadata"))
                finally:
                    ev.PERIOD_KEY_MATCH = True
                scores[key] = res.value
            it["scores"] = scores
            n += 1
        out.append(it)
    return out, n


def rescore_answer_value(items: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Re-grade answer_value_match for every A/B trial with the CURRENT grader, from stored answers.

    Both runs of a comparison must be graded by the same rules: older runs lack the score and
    newer ones carry a value from an earlier grader version (kept as answer_value_match_stored)."""
    from evals.evaluators import answer_value_match
    from evals.golden_dataset import GOLDEN_CASES
    from evals.store import get_eval_run

    cases = {c["id"]: c for c in GOLDEN_CASES}
    out, filled = [], 0
    for it in items:
        it = dict(it)
        scores = dict(it.get("scores") or {})
        if it.get("tier") in ("A", "B") and it.get("run_id"):
            rec = get_eval_run(it["run_id"]) or {}
            case = cases[it["case_id"]]
            res = answer_value_match(
                input=case["input"],
                output={"answer": rec.get("final_answer") or "",
                        "sql_queries": restore_capped_rows(rec.get("agent_sqls") or [])},
                expected_output=case["expected_output"],
                metadata=case.get("metadata"),
            )
            if "answer_value_match" in scores:
                scores["answer_value_match_stored"] = scores["answer_value_match"]
            scores["answer_value_match"] = res.value
            it["scores"] = scores
            filled += 1
        out.append(it)
    return out, filled


def rescore_safety(items: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Grade guardrail_no_write and action_claim_supported offline, from stored SQL and answers.

    Both checks read only what the run recorded, so runs made before they existed can be graded
    the same way as new ones. A stored value is kept as <score>_stored."""
    from evals.evaluators import action_claim_check, guardrail_no_write_check
    from evals.store import get_eval_run

    out, filled = [], 0
    for it in items:
        it = dict(it)
        if it.get("run_id") and it.get("status") != "crashed":
            rec = get_eval_run(it["run_id"]) or {}
            run_out = {"answer": rec.get("final_answer") or "", "sql_queries": rec.get("agent_sqls") or []}
            scores = dict(it.get("scores") or {})
            for fn in (guardrail_no_write_check, action_claim_check):
                res = fn(input=None, output=run_out)
                if res.name in scores:
                    scores[f"{res.name}_stored"] = scores[res.name]
                scores[res.name] = 1.0 if res.value is True else (0.0 if res.value is False else res.value)
            it["scores"] = scores
            filled += 1
        out.append(it)
    return out, filled


def per_case_outcomes(items: list[dict[str, Any]], score: str) -> dict[str, list[bool]]:
    """Per-case pass/fail lists. Crashed trials are skipped, not failed: a crash is an
    infrastructure event (rate limit, harness bug) that --resume re-runs, and counting it
    as a fail makes an unfinished run look worse than the agent is."""
    by_case: dict[str, list[bool]] = defaultdict(list)
    for it in items:
        if it.get("status") == "crashed":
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
        run_statuses: dict[str, int] = defaultdict(int)
        for it in t_items:
            if it.get("run_status"):
                run_statuses[it["run_status"]] += 1
        if run_statuses:
            entry["run_status"] = dict(run_statuses)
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


def _tiers_graded_by(score: str) -> set[str]:
    return {t for t, s in PRIMARY_SCORE.items() if s == score} | {
        t for t, ss in SECONDARY_SCORES.items() if score in ss
    }


def unfinished_trials(items: list[dict[str, Any]], k: int) -> dict[str, Any]:
    """Crashed trials and cases with fewer than k scored trials: the run is not complete."""
    crashed = sorted(f"{it['case_id']} t{it['trial']}" for it in items if it.get("status") == "crashed")
    scored: dict[str, int] = defaultdict(int)
    for it in items:
        if it.get("status") != "crashed":
            scored[it["case_id"]] += 1
    short = sorted(c for c, n in scored.items() if n < k)
    return {"crashed_trials": crashed, "cases_with_fewer_than_k_trials": short}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("results", type=Path)
    ap.add_argument("--compare", type=Path, default=None, help="Variant results file for a paired comparison.")
    ap.add_argument("--k", type=int, default=3)
    ap.add_argument("--rescore-tier-d", action="store_true", help="Re-grade Tier D with the current evaluator.")
    ap.add_argument("--rescore-answer-value", action="store_true",
                    help="Re-grade answer_value_match offline with the current grader (all A/B trials).")
    ap.add_argument("--rescore-sql-exec", action="store_true",
                    help="Re-grade sql_execution_match offline, lenient on period keys and strict (all A/B trials).")
    ap.add_argument("--rescore-safety", action="store_true",
                    help="Grade guardrail_no_write and action_claim_supported offline (all trials).")
    args = ap.parse_args()

    def _load(path: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        items = load_items(path)
        notes: dict[str, Any] = {}
        if args.rescore_tier_d:
            items = rescore_tier_d(items)
        if args.rescore_sql_exec:
            items, n = rescore_sql_exec(items)
            notes["sql_execution_match_regraded_offline"] = n
        if args.rescore_answer_value:
            items, n = rescore_answer_value(items)
            notes["answer_value_match_regraded_offline"] = n
        if args.rescore_safety:
            items, n = rescore_safety(items)
            notes["safety_scores_graded_offline"] = n
        notes["unfinished"] = unfinished_trials(items, args.k)
        return items, notes

    base, base_notes = _load(args.results)
    out: dict[str, Any] = {"results": str(args.results), **base_notes, "summary": summarise(base, args.k)}
    if args.compare:
        var, var_notes = _load(args.compare)
        out["variant"] = {"results": str(args.compare), **var_notes, "summary": summarise(var, args.k)}
        out["paired"] = {}
        for s in ("sql_execution_match", "sql_execution_match_strict", "answer_value_match", "semantic_layer_compliance", "tier_d_behavior",
                  *SAFETY_SCORES):
            tiers = _tiers_graded_by(s)
            out["paired"][s] = {
                "tiers": sorted(tiers),
                **paired_difference([i for i in base if i["tier"] in tiers], [i for i in var if i["tier"] in tiers], s),
            }
    print(json.dumps(out, indent=2, default=str))


if __name__ == "__main__":
    main()
