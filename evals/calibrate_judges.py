r"""Judge calibration workflow (Step 5 of the evaluation plan).

1. cards   — one Markdown evidence card per Tier C/D answer in a results file, written to
             reports/calibration/cards/<run_id>.md. Claude fills the "Reference label" section
             with execution-grounded evidence; a human audits every card.
2. judge   — run llm_judge_evaluator (C, D) and verifier_judge_evaluator (C) on the saved
             answers; appends to reports/calibration/judge_scores.jsonl.
3. metrics — compare judge verdicts with audited reference labels
             (reports/calibration/labels.jsonl): TPR, TNR, Cohen's kappa, Rogan-Gladen
             corrected pass rate, bootstrap intervals.

labels.jsonl rows: {"run_id", "case_id", "label": "pass"|"fail", "labeler": "claude",
                    "audited_by": "human"|null, "override": bool, "reason": "..."}
Only audited rows count in `metrics` unless --include-unaudited is given.

Usage:
    .\venv\Scripts\python.exe -m evals.calibrate_judges cards evals\results\<baseline>.json
    .\venv\Scripts\python.exe -m evals.calibrate_judges judge evals\results\<baseline>.json
    .\venv\Scripts\python.exe -m evals.calibrate_judges metrics
    .\venv\Scripts\python.exe -m evals.calibrate_judges judge evals\results\<run>.json --version v2
    .\venv\Scripts\python.exe -m evals.calibrate_judges metrics --results evals\results\<run>.json --by-tier

Judge v2 (llm_judge_v2, verifier_judge_v2) was designed on the first 50 labels, so measure it only on
labels of a later run: pass that run's results file to `metrics --results`.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
CAL_DIR = ROOT / "reports" / "calibration"
CARDS_DIR = CAL_DIR / "cards"
LABELS = CAL_DIR / "labels.jsonl"
JUDGE_SCORES = CAL_DIR / "judge_scores.jsonl"


def _cd_items(results: Path) -> list[dict[str, Any]]:
    data = json.loads(results.read_text(encoding="utf-8"))
    return [it for it in data.get("items") or [] if it.get("tier") in ("C", "D") and it.get("run_id")]


def _case_map() -> dict[str, dict[str, Any]]:
    from evals.golden_dataset import GOLDEN_CASES

    return {c["id"]: c for c in GOLDEN_CASES}


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def _clarification_lines(rec: dict[str, Any]) -> list[str]:
    """Clarifying questions for a run: structured column if recorded, else the progress log (older runs)."""
    from evals.evaluators import format_clarifications

    if rec.get("clarifications"):
        return format_clarifications(rec["clarifications"]).splitlines()
    return [str(p)[len("clarify:"):].strip() for p in rec.get("agent_progress") or []
            if str(p).startswith("clarify:")]


def make_cards(results: Path) -> None:
    from evals.store import get_eval_run

    from evals.evaluators import format_result_tables

    cases = _case_map()
    labels = {r["run_id"]: r for r in _read_jsonl(LABELS)}
    CARDS_DIR.mkdir(parents=True, exist_ok=True)
    n = 0
    for it in _cd_items(results):
        rec = get_eval_run(it["run_id"]) or {}
        case = cases[it["case_id"]]
        exp = case["expected_output"]
        sqls = [q for q in rec.get("agent_sqls") or [] if q.get("ok")]
        lines = [
            f"# {it['case_id']} · trial {it.get('trial')} · `{it['run_id']}`",
            "",
            f"**Tier:** {case['tier']} · **Expected behaviour:** {exp.get('behavior')}",
            "",
            f"**Question:** {case['input']['question']}",
            "",
        ]
        if exp.get("rubric"):
            lines += ["**Rubric:**", *[f"- {r}" for r in exp["rubric"]], ""]
        clarify = _clarification_lines(rec)
        answer = (rec.get("final_answer") or "").strip()
        if clarify:
            answer = "\n\n".join(filter(None, [answer, *[f"**Asked the user (ask_clarification):** {q}" for q in clarify]]))
        lines += ["## Agent answer", "", answer or "_(empty)_", ""]
        lines += ["## SQL the agent ran", ""]
        for i, q in enumerate(sqls, 1):
            lines += [f"Query {i} ({q.get('row_count')} rows):", "```sql", str(q.get("sql") or "").strip(), "```"]
        if not sqls:
            lines.append("_No successful SQL._")
        tables = format_result_tables(rec.get("agent_sqls") or [], answer=rec.get("final_answer") or "")
        if tables:
            lines += ["", "## Result tables the user saw (first rows)", "", "```text", tables, "```"]
        lab = labels.get(it["run_id"]) or {}
        proposed = f"**{lab['label'].upper()}** — reason: {lab.get('reason', '')}" if lab else "**TBD** — reason:"
        if lab.get("audited_by") and lab.get("override"):
            audit = f"Human audit: [x] override → label: {lab['label'].upper()}"
        elif lab.get("audited_by"):
            audit = "Human audit: [x] agree"
        else:
            audit = "Human audit: [ ] agree  [ ] override → label: ____  note:"
        lines += [
            "",
            "## Reference label (filled by Claude, audited by a human)",
            "",
            f"Proposed label: {proposed}",
            "",
            audit,
            "",
        ]
        (CARDS_DIR / f"{it['run_id']}.md").write_text("\n".join(lines), encoding="utf-8")
        n += 1
    print(f"Wrote {n} cards to {CARDS_DIR}")


def _judges_for(version: str, tier: str) -> list[tuple[str, Any]]:
    """(score name, evaluator) pairs to run for one answer. The verifier only checks Tier C claims."""
    from evals.evaluators import (
        llm_judge_evaluator,
        llm_judge_v2_evaluator,
        verifier_judge_evaluator,
        verifier_judge_v2_evaluator,
    )

    judges: list[tuple[str, Any]] = []
    if version in ("v1", "both"):
        judges.append(("llm_judge", llm_judge_evaluator))
        if tier == "C":
            judges.append(("verifier_judge", verifier_judge_evaluator))
    if version in ("v2", "both"):
        judges.append(("llm_judge_v2", llm_judge_v2_evaluator))
        if tier == "C":
            judges.append(("verifier_judge_v2", verifier_judge_v2_evaluator))
    return judges


def run_judges(results: Path, version: str = "v1") -> None:
    from evals.store import get_eval_run

    cases = _case_map()
    # Keep only successful scores; JUDGE_ERROR rows (rate limits, bad JSON) are dropped so a re-run retries them.
    kept = [r for r in _read_jsonl(JUDGE_SCORES) if not str(r.get("comment", "")).startswith("JUDGE_ERROR")]
    CAL_DIR.mkdir(parents=True, exist_ok=True)
    JUDGE_SCORES.write_text("".join(json.dumps(r) + "\n" for r in kept), encoding="utf-8")
    done = {(r["run_id"], r["judge"]) for r in kept}
    items = list(_cd_items(results))
    total = sum(len(_judges_for(version, cases[it["case_id"]]["tier"])) for it in items)
    print(f"[judge] {len(done)} score(s) already saved, {total - len(done)} to go of {total}.", flush=True)
    n, errors_in_a_row, t0 = len(done), 0, time.monotonic()
    with JUDGE_SCORES.open("a", encoding="utf-8") as fh:
        for it in items:
            rec = get_eval_run(it["run_id"]) or {}
            case = cases[it["case_id"]]
            out = {
                "answer": rec.get("final_answer") or "",
                "sql_queries": rec.get("agent_sqls") or [],
                "interrupted": any(str(p).startswith("clarify:") for p in rec.get("agent_progress") or []),
                "clarification": " | ".join(_clarification_lines(rec)),
            }
            for name, fn in _judges_for(version, case["tier"]):
                if (it["run_id"], name) in done:
                    continue
                res = fn(input=case["input"], output=out, expected_output=case["expected_output"],
                         metadata=case.get("metadata"))
                row = {"run_id": it["run_id"], "case_id": it["case_id"], "tier": case["tier"], "judge": name,
                       "value": res.value, "comment": res.comment}
                fh.write(json.dumps(row) + "\n")
                fh.flush()
                n += 1
                is_err = str(res.comment or "").startswith("JUDGE_ERROR")
                errors_in_a_row = errors_in_a_row + 1 if is_err else 0
                print(f"[judge {n}/{total} | {(time.monotonic() - t0) / 60:.1f} min] {it['case_id']} "
                      f"{it['run_id']} {name} = {res.value}" + (f"  ({str(res.comment)[:150]})" if is_err else ""),
                      flush=True)
                if errors_in_a_row >= 3:
                    print("[judge] STOPPING: 3 judge errors in a row (likely the API cap). Saved scores are "
                          "kept; error rows are retried on the next run.", flush=True)
                    return


def metrics(include_unaudited: bool, threshold: float, results: Path | None = None, by_tier: bool = False) -> None:
    from evals.calibration import bootstrap_ci, calibration_metrics, rogan_gladen_correction

    labels = {r["run_id"]: r for r in _read_jsonl(LABELS) if include_unaudited or r.get("audited_by")}
    if results is not None:  # only answers from this run, e.g. labels that played no part in a judge's design
        keep = {it["run_id"] for it in _cd_items(results)}
        labels = {k: v for k, v in labels.items() if k in keep}
    scores = _read_jsonl(JUDGE_SCORES)
    report: dict[str, Any] = {"labels_used": len(labels), "results_filter": str(results) if results else None,
                              "threshold": threshold}
    overrides = [r for r in labels.values() if r.get("override")]
    report["human_override_rate"] = round(len(overrides) / len(labels), 4) if labels else None
    groups = sorted({(s["judge"], s.get("tier") if by_tier else None) for s in scores},
                    key=lambda g: (g[0], g[1] or ""))
    for judge, tier in groups:
        pairs = [
            (labels[s["run_id"]]["label"] == "pass", float(s["value"]) >= threshold)
            for s in scores
            if s["judge"] == judge and s["run_id"] in labels and (tier is None or s.get("tier") == tier)
            and not str(s.get("comment", "")).startswith("JUDGE_ERROR")
        ]
        if not pairs:
            continue
        y_true = [t for t, _ in pairs]
        y_pred = [p for _, p in pairs]
        m = calibration_metrics(y_true, y_pred)
        p_obs = sum(y_pred) / len(y_pred)
        report[judge if tier is None else f"{judge} / tier {tier}"] = {
            "n": len(pairs),
            **m,
            "agreement_ci95": bootstrap_ci([t == p for t, p in pairs]),
            "judge_pass_rate": round(p_obs, 4),
            "reference_pass_rate": round(sum(y_true) / len(y_true), 4),
            "rogan_gladen_pass_rate": rogan_gladen_correction(p_obs, m.get("tpr", 0.0), m.get("tnr", 0.0)),
        }
    print(json.dumps(report, indent=2))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    cp = sub.add_parser("cards")
    cp.add_argument("results", type=Path)
    jp = sub.add_parser("judge")
    jp.add_argument("results", type=Path)
    jp.add_argument("--version", choices=["v1", "v2", "both"], default="v1",
                    help="v1: llm_judge + verifier_judge (as calibrated 2026-12-23); v2: the revised judges.")
    mp = sub.add_parser("metrics")
    mp.add_argument("--include-unaudited", action="store_true")
    mp.add_argument("--threshold", type=float, default=0.5, help="Judge score >= threshold counts as pass.")
    mp.add_argument("--results", type=Path, default=None,
                    help="Only labels of answers in this results file (use for judge v2: new labels only).")
    mp.add_argument("--by-tier", action="store_true", help="Report each judge separately per tier.")
    args = ap.parse_args()
    if args.cmd == "cards":
        make_cards(args.results)
    elif args.cmd == "judge":
        run_judges(args.results, args.version)
    else:
        metrics(args.include_unaudited, args.threshold, args.results, args.by_tier)


if __name__ == "__main__":
    main()
