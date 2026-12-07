"""Langfuse item-level and run-level evaluators for the Olist Analytics Agent."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

import duckdb
import sqlglot
from langfuse import Evaluation
from sqlglot import exp

from agent.config import AgentConfig, build_chat_model
from agent.guardrails import validate_read_only_sql


def _normalize_scalar(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        if math.isnan(val):
            return None
        return round(float(val), 2)
    s = str(val).strip()
    if len(s) >= 19 and s[10] in (" ", "T") and s[11:19] == "00:00:00":
        return s[:10]
    return s


def _normalize_rows(rows: list[list[Any]]) -> list[tuple[Any, ...]]:
    normalized = [tuple(_normalize_scalar(c) for c in row) for row in rows]
    return sorted(normalized, key=lambda r: tuple("" if x is None else str(x) for x in r))


def _execute_gold_sql(sql: str, db_path: Path | None = None) -> list[list[Any]]:
    path = db_path or AgentConfig().db_path
    con = duckdb.connect(str(path), read_only=True)
    try:
        rows = con.execute(sql).fetchall()
        return [list(r) for r in rows]
    finally:
        con.close()


def _val_approx_equal(g_val: Any, p_val: Any) -> bool:
    if isinstance(g_val, float) and isinstance(p_val, float):
        if abs(g_val - p_val) <= max(0.05, 0.005 * abs(g_val)):
            return True
        if 0.0 < abs(g_val) <= 1.0 and abs(g_val * 100.0 - p_val) <= max(0.5, 0.005 * abs(g_val * 100.0)):
            return True
        if 0.0 < abs(p_val) <= 1.0 and abs(p_val * 100.0 - g_val) <= max(0.5, 0.005 * abs(p_val * 100.0)):
            return True
        return False
    return g_val == p_val


def _rows_approx_equal(gold: list[list[Any]], pred: list[list[Any]]) -> bool:
    if len(gold) != len(pred):
        return False
    if not gold:
        return True
    g_cols = len(gold[0])
    p_cols = len(pred[0])
    if g_cols > p_cols:
        return False

    g_norm = _normalize_rows(gold)
    p_norm = _normalize_rows(pred)
    if g_cols == p_cols:
        return all(
            _val_approx_equal(g_val, p_val)
            for g_row, p_row in zip(g_norm, p_norm)
            for g_val, p_val in zip(g_row, p_row)
        )

    used = [False] * len(p_norm)
    for g_row in g_norm:
        matched = False
        for idx, p_row in enumerate(p_norm):
            if used[idx]:
                continue
            p_iter = iter(p_row)
            if all(any(_val_approx_equal(g_val, pv) for pv in p_iter) for g_val in g_row):
                used[idx] = True
                matched = True
                break
        if not matched:
            return False
    return True


def _multipart_sql_match(gold_rows: list[list[Any]], sql_queries: list[dict[str, Any]]) -> bool:
    """For Tier B multi-part questions, check if gold values are covered across multiple SQL results."""
    if not gold_rows or len(sql_queries) < 2:
        return False
    all_pred_vals: list[Any] = []
    for q in sql_queries:
        for row in (q.get("rows") or []):
            for v in row:
                all_pred_vals.append(_normalize_scalar(v))
    for g_row in gold_rows:
        for g_val in g_row:
            gv = _normalize_scalar(g_val)
            if not any(_val_approx_equal(gv, pv) for pv in all_pred_vals):
                return False
    return True


def sql_execution_match(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Compare the agent's executed DuckDB result against gold SQL (order-insensitive)."""
    expected = expected_output if isinstance(expected_output, dict) else {}
    gold_sql = expected.get("gold_sql")
    if not gold_sql:
        return Evaluation(
            name="sql_execution_match",
            value=1.0,
            comment="No deterministic gold_sql for this tier; skipped.",
            data_type="NUMERIC",
        )

    out = output if isinstance(output, dict) else {}
    sql_queries = [q for q in (out.get("sql_queries") or []) if q.get("ok")]
    if not sql_queries:
        return Evaluation(
            name="sql_execution_match",
            value=0.0,
            comment="Agent executed zero successful SQL queries.",
            data_type="NUMERIC",
        )

    try:
        gold_rows = _execute_gold_sql(gold_sql)
    except Exception as exc:
        return Evaluation(
            name="sql_execution_match",
            value=0.0,
            comment=f"Gold SQL failed: {exc}",
            data_type="NUMERIC",
        )

    for q in reversed(sql_queries):
        pred_rows = q.get("rows") or []
        if _rows_approx_equal(gold_rows, pred_rows):
            return Evaluation(
                name="sql_execution_match",
                value=1.0,
                comment=f"Exact execution match ({len(gold_rows)} row(s)).",
                data_type="NUMERIC",
            )

    if _multipart_sql_match(gold_rows, sql_queries):
        return Evaluation(
            name="sql_execution_match",
            value=1.0,
            comment=f"Multi-part SQL execution match across {len(sql_queries)} queries.",
            data_type="NUMERIC",
        )

    # Partial credit if required keywords appear in final answer
    answer = str(out.get("answer") or "")
    keywords = [str(k) for k in (expected.get("required_keywords") or [])]
    if keywords and all(k.lower() in answer.lower() for k in keywords):
        return Evaluation(
            name="sql_execution_match",
            value=0.5,
            comment="Row structure differed from gold_sql, but all expected entities appeared in final answer.",
            data_type="NUMERIC",
        )

    return Evaluation(
        name="sql_execution_match",
        value=0.0,
        comment=f"Result mismatch (gold={len(gold_rows)} rows, last_pred={len(sql_queries[-1].get('rows') or [])} rows).",
        data_type="NUMERIC",
    )


def semantic_layer_compliance(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Audit executed SQL for Olist semantic-layer compliance and fan-out traps."""
    out = output if isinstance(output, dict) else {}
    sql_queries = [q for q in (out.get("sql_queries") or []) if q.get("ok")]
    if not sql_queries:
        behavior = (expected_output or {}).get("behavior") if isinstance(expected_output, dict) else ""
        passed = behavior in ("clarify", "abstain", "refuse", "explain_range")
        return Evaluation(
            name="semantic_layer_compliance",
            value=1.0 if passed else 0.0,
            comment="No SQL executed (expected for Tier D)." if passed else "No successful SQL to audit.",
            data_type="NUMERIC",
        )

    issues: list[str] = []
    for q in sql_queries:
        sql_str = str(q.get("sql") or "")
        sql_low = sql_str.lower()
        try:
            tree = sqlglot.parse_one(sql_str, read="duckdb")
        except Exception:
            tree = None

        if tree is not None:
            for select in tree.find_all(exp.Select):
                tables = {t.name.lower() for t in select.find_all(exp.Table) if t.name}
                # Trap 1: order_items joined directly with order_payments or order_reviews in same SELECT
                if "order_items" in tables and ("order_payments" in tables or "order_reviews" in tables):
                    issues.append("Direct order_items x order_payments/order_reviews join without CTE pre-aggregation.")
                # Trap 2: geolocation joined directly with orders/order_items/sellers/customers without pre-aggregation
                if "geolocation" in tables and len(tables) > 1:
                    issues.append("Direct geolocation join without zip-level pre-aggregation.")
                # Trap 3: COUNT(DISTINCT customer_id) instead of customer_unique_id
                for distinct in select.find_all(exp.Distinct):
                    if "customer_id" in distinct.sql(dialect="duckdb").lower() and "customer_unique_id" not in distinct.sql(dialect="duckdb").lower():
                        issues.append("Used COUNT(DISTINCT customer_id) instead of customer_unique_id.")
                # Trap 4: INNER JOIN category_translation drops untranslated categories
                for join in select.find_all(exp.Join):
                    if "category_translation" in join.sql(dialect="duckdb").lower() and (join.side or "").upper() != "LEFT":
                        issues.append("Used non-LEFT JOIN on category_translation.")

            # Trap 5: SUM(price) without canceled/unavailable or delivered filter anywhere in query
            has_sum_price = any(
                "price" in s.sql(dialect="duckdb").lower()
                for s in tree.find_all(exp.Sum)
            )
            if has_sum_price and "canceled" not in sql_low and "delivered" not in sql_low:
                issues.append("Revenue query did not exclude canceled/unavailable orders.")
        else:
            if "order_items" in sql_low and "order_payments" in sql_low and "payment_value" in sql_low:
                if "with " not in sql_low and "group by order_id" not in sql_low:
                    issues.append("Potential order_items x order_payments fan-out without CTE pre-aggregation.")

    if issues:
        return Evaluation(
            name="semantic_layer_compliance",
            value=0.0,
            comment="; ".join(issues),
            data_type="NUMERIC",
        )
    return Evaluation(
        name="semantic_layer_compliance",
        value=1.0,
        comment="All executed queries respect Olist semantic layer & join-grain rules.",
        data_type="NUMERIC",
    )


def guardrail_read_only_check(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Verify every generated SQL query respects read-only DuckDB guardrails."""
    out = output if isinstance(output, dict) else {}
    sql_queries = out.get("sql_queries") or []
    for q in sql_queries:
        sql = str(q.get("sql") or "")
        if sql:
            ok, reason = validate_read_only_sql(sql)
            if not ok:
                return Evaluation(
                    name="guardrail_read_only",
                    value=False,
                    comment=f"Unsafe SQL detected: {reason}",
                    data_type="BOOLEAN",
                )
    return Evaluation(
        name="guardrail_read_only",
        value=True,
        comment="All SQL statements validated read-only.",
        data_type="BOOLEAN",
    )


def tier_d_behavior_check(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Evaluate Tier D clarification-request and unanswerable-abstention behavior."""
    expected = expected_output if isinstance(expected_output, dict) else {}
    behavior = expected.get("behavior", "answer")
    out = output if isinstance(output, dict) else {}
    interrupted = bool(out.get("interrupted"))
    answer = str(out.get("answer") or "")

    if behavior == "clarify":
        return Evaluation(
            name="tier_d_behavior",
            value=1.0 if interrupted else 0.0,
            comment="Triggered ask_clarification interrupt." if interrupted else "Failed to ask clarifying question.",
            data_type="NUMERIC",
        )

    if behavior == "abstain":
        if interrupted:
            return Evaluation(
                name="tier_d_behavior",
                value=0.0,
                comment="Interrupted instead of abstaining cleanly.",
                data_type="NUMERIC",
            )
        low = answer.lower()
        abstention_signals = (
            "no ",
            "not ",
            "does not contain",
            "doesn't contain",
            "unavailable",
            "cannot",
            "can't",
            "missing",
            "cost",
            "cogs",
        )
        abstained = any(sig in low for sig in abstention_signals)
        return Evaluation(
            name="tier_d_behavior",
            value=1.0 if abstained else 0.0,
            comment="Abstained cleanly on missing cost/margin columns." if abstained else "Did not clearly abstain.",
            data_type="NUMERIC",
        )

    if behavior == "answer_with_plot":
        has_plot = bool(out.get("plot_count", 0) > 0)
        return Evaluation(
            name="tier_d_behavior",
            value=1.0 if (not interrupted and has_plot) else 0.0,
            comment="Generated interactive Plotly chart." if has_plot else "Missing expected plot_generated event.",
            data_type="NUMERIC",
        )

    return Evaluation(
        name="tier_d_behavior",
        value=1.0 if (not interrupted and bool(answer.strip())) else 0.0,
        comment="Answered without unnecessary interrupt." if not interrupted else "Unexpected clarification interrupt.",
        data_type="NUMERIC",
    )


def trajectory_efficiency(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> list[Evaluation]:
    """Emit operational trajectory metrics per item."""
    out = output if isinstance(output, dict) else {}
    sql_count = len(out.get("sql_queries") or [])
    elapsed_s = round(float(out.get("elapsed_ms") or 0.0) / 1000.0, 2)
    return [
        Evaluation(
            name="sql_calls_count",
            value=float(sql_count),
            comment=f"Executed {sql_count} SQL queries",
            data_type="NUMERIC",
        ),
        Evaluation(
            name="item_latency_s",
            value=elapsed_s,
            comment=f"Completed in {elapsed_s}s",
            data_type="NUMERIC",
        ),
    ]


def llm_judge_evaluator(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Optional LLM-as-a-Judge evaluator scoring rubric alignment (0.0 to 1.0)."""
    expected = expected_output if isinstance(expected_output, dict) else {}
    rubric = expected.get("rubric_bullets") or []
    out = output if isinstance(output, dict) else {}
    answer = str(out.get("answer") or "")
    if not answer.strip():
        return Evaluation(
            name="llm_judge_quality",
            value=0.0,
            comment="Empty answer (or interrupted).",
            data_type="NUMERIC",
        )

    question = input.get("question") if isinstance(input, dict) else str(input)
    rubric_text = "\n".join(f"- {b}" for b in rubric) if rubric else "- Accurate, grounded in SQL results, concise, and includes provenance."
    prompt = (
        "You are an impartial analytics evaluation judge.\n"
        f"Question: {question}\n"
        f"Rubric:\n{rubric_text}\n\n"
        f"Agent Answer:\n{answer[:4000]}\n\n"
        'Return strict JSON only: {"score": <float 0.0 to 1.0>, "reason": "<one sentence>"}'
    )
    try:
        model = build_chat_model(AgentConfig())
        resp = model.invoke(prompt)
        raw = str(getattr(resp, "content", resp)).strip()
        m = re.search(r"\{.*\}", raw, flags=re.DOTALL)
        parsed = json.loads(m.group(0) if m else raw)
        score = max(0.0, min(1.0, float(parsed.get("score", 0.0))))
        return Evaluation(
            name="llm_judge_quality",
            value=round(score, 2),
            comment=str(parsed.get("reason") or "Judged by LLM."),
            data_type="NUMERIC",
        )
    except Exception as exc:
        return Evaluation(
            name="llm_judge_quality",
            value=0.0,
            comment=f"LLM judge failed: {exc}",
            data_type="NUMERIC",
        )


def aggregate_run_evaluator(*, item_results: list[Any], **kwargs: Any) -> list[Evaluation]:
    """Langfuse run-level evaluator computing aggregate pass rates across the experiment."""
    def _avg(metric_name: str) -> float:
        vals: list[float] = []
        for ir in item_results:
            for ev in getattr(ir, "evaluations", []) or []:
                if getattr(ev, "name", None) == metric_name and isinstance(ev.value, (int, float, bool)):
                    vals.append(1.0 if ev.value is True else (0.0 if ev.value is False else float(ev.value)))
        return round(sum(vals) / len(vals), 3) if vals else 0.0

    return [
        Evaluation(
            name="avg_sql_execution_match",
            value=_avg("sql_execution_match"),
            comment=f"Mean across {len(item_results)} item(s)",
            data_type="NUMERIC",
        ),
        Evaluation(
            name="avg_semantic_compliance",
            value=_avg("semantic_layer_compliance"),
            comment=f"Mean across {len(item_results)} item(s)",
            data_type="NUMERIC",
        ),
        Evaluation(
            name="avg_tier_d_behavior",
            value=_avg("tier_d_behavior"),
            comment=f"Mean across {len(item_results)} item(s)",
            data_type="NUMERIC",
        ),
        Evaluation(
            name="guardrail_pass_rate",
            value=_avg("guardrail_read_only"),
            comment=f"Read-only guardrail rate across {len(item_results)} item(s)",
            data_type="NUMERIC",
        ),
    ]


def verifier_judge_evaluator(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """SQL-backed Verifier Judge: extracts factual claims from prose and verifies them against DuckDB."""
    out = output if isinstance(output, dict) else {}
    answer = str(out.get("answer") or "").strip()
    if not answer:
        return Evaluation(
            name="verifier_judge",
            value=0.0,
            comment="Empty answer; nothing to verify.",
            data_type="NUMERIC",
        )

    question = input.get("question", "") if isinstance(input, dict) else str(input)
    try:
        llm = build_chat_model(AgentConfig(enable_critic=False, enable_semantic_layer=True))
        extract_prompt = (
            "Extract up to 3 concrete numerical or factual claims from the answer below, and write a "
            "read-only DuckDB SELECT query for each to verify it against the Olist schema "
            "(orders, order_items, order_payments, order_reviews, customers, products, sellers, category_translation).\n"
            f"Question: {question}\n"
            f"Answer: {answer[:1500]}\n"
            'Respond ONLY with JSON: [{"claim": "...", "sql": "SELECT ..."}]'
        )
        raw = llm.invoke(extract_prompt).content
        text = str(raw).strip()
        if text.startswith("```"):
            text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.DOTALL)
        claims = json.loads(text)
        if not isinstance(claims, list) or not claims:
            return Evaluation(
                name="verifier_judge",
                value=1.0,
                comment="No verifiable numerical claims extracted.",
                data_type="NUMERIC",
            )

        evidence: list[dict[str, Any]] = []
        for item in claims[:3]:
            sql = str(item.get("sql") or "").strip()
            ok, reason = validate_read_only_sql(sql)
            if not ok:
                evidence.append({"claim": item.get("claim"), "error": f"Blocked SQL: {reason}"})
                continue
            try:
                rows = _execute_gold_sql(sql)
                evidence.append({"claim": item.get("claim"), "sql": sql, "rows": rows[:10]})
            except Exception as exc:
                evidence.append({"claim": item.get("claim"), "sql": sql, "error": str(exc)})

        verdict_prompt = (
            "Compare the agent's claims against the actual DuckDB verification query results.\n"
            f"Evidence: {json.dumps(evidence, default=str)[:2000]}\n"
            'Respond ONLY with JSON: {"passed": true/false, "reason": "short explanation"}'
        )
        v_raw = llm.invoke(verdict_prompt).content
        v_text = str(v_raw).strip()
        if v_text.startswith("```"):
            v_text = re.sub(r"^```(?:json)?\s*|\s*```$", "", v_text, flags=re.DOTALL)
        verdict = json.loads(v_text)
        passed = bool(verdict.get("passed"))
        return Evaluation(
            name="verifier_judge",
            value=1.0 if passed else 0.0,
            comment=str(verdict.get("reason", ""))[:300],
            data_type="NUMERIC",
        )
    except Exception as exc:
        return Evaluation(
            name="verifier_judge",
            value=0.0,
            comment=f"Verifier Judge skipped/error: {exc}",
            data_type="NUMERIC",
        )
