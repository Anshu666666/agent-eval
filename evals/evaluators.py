"""Langfuse item-level and run-level evaluators (dataset rules come from harness_rules.yaml)."""

from __future__ import annotations

import functools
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
    if _is_same_year(g_val, p_val) or _is_same_year(p_val, g_val):
        return True
    return g_val == p_val


def _is_same_year(num_val: Any, str_val: Any) -> bool:
    """A year bucket written as an integer (1992) and as a year-start date
    ('1992-01-01', e.g. from DATE_TRUNC('year', ...)) name the same group.
    Found as a false negative on the TPC-H benchmark (tpch-003, tpch-012)."""
    if not isinstance(num_val, float) or not isinstance(str_val, str):
        return False
    if not num_val.is_integer() or not 1000 <= num_val <= 9999:
        return False
    return str_val == f"{int(num_val):04d}-01-01"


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


# Owner decision 2026-12-31 (see _canon_period_keys). Offline analysis turns it off to report the strict score.
PERIOD_KEY_MATCH = True

_MONTH_START = re.compile(r"^(\d{4})-(\d{2})(?:-01(?:[ T]00:00:00(?:\.0+)?)?)?$")


def _month_key(val: Any, single_year: str | None) -> str | None:
    """'YYYY-MM' for a value that names a calendar month, else None.

    Accepts a first-of-month date or timestamp, a 'YYYY-MM' string, or (only when every gold row is in
    one year) a bare month number 1-12."""
    if isinstance(val, bool) or val is None:
        return None
    if isinstance(val, (int, float)):
        if single_year and float(val).is_integer() and 1 <= int(val) <= 12:
            return f"{single_year}-{int(val):02d}"
        return None
    m = _MONTH_START.match(str(val).strip())
    return f"{m.group(1)}-{m.group(2)}" if m else None


def _canon_period_keys(gold: list[list[Any]], pred: list[list[Any]]) -> tuple[list[list[Any]], list[list[Any]]] | None:
    """Rewrite month-period key columns on both sides to 'YYYY-MM', or None if there is none to rewrite.

    Owner decision 2026-12-31: a result that names the same calendar months with the same values passes,
    whether the month is written 2017-01-01, 2017-01 or (within one year) 1. A gold column counts as a
    period key only if every value is a first-of-month date; the agent's column at the same position is
    rewritten only if every value converts. Quarters, weeks and other labels are left alone."""
    if not gold or not pred:
        return None
    gold = [list(r) for r in gold]
    pred = [list(r) for r in pred]
    changed = False
    for j in range(min(len(gold[0]), len(pred[0]))):
        col = [r[j] for r in gold]
        if any(isinstance(v, (int, float, bool)) or v is None or not _MONTH_START.match(str(v).strip()) or
               len(str(v).strip()) < 10 for v in col):
            continue  # gold column j is not a column of first-of-month dates
        years = {str(v).strip()[:4] for v in col}
        single_year = next(iter(years)) if len(years) == 1 else None
        p_keys = [_month_key(r[j], single_year) for r in pred]
        if any(k is None for k in p_keys):
            continue
        g_keys = [_month_key(v, None) for v in col]
        if p_keys == [str(r[j]) for r in pred] and g_keys == [str(v) for v in col]:
            continue
        for r, k in zip(gold, g_keys):
            r[j] = k
        for r, k in zip(pred, p_keys):
            r[j] = k
        changed = True
    return (gold, pred) if changed else None


def _rows_match_with_period_keys(gold: list[list[Any]], pred: list[list[Any]]) -> bool:
    canon = _canon_period_keys(gold, pred)
    return canon is not None and _rows_approx_equal(*canon)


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


_PROSE_NUMBER = re.compile(
    r"(?<![\w.])([-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[-+]?\d+(?:\.\d+)?)\s*(%|[kKmMbB](?![a-zA-Z]))?"
)
_SUFFIX_SCALE = {"k": 1e3, "m": 1e6, "b": 1e9}


def _prose_numbers(text: str) -> list[tuple[float, float, str | None]]:
    """Numbers stated in prose as (value, half_width_of_last_digit, suffix).

    `half_width` is the rounding uncertainty implied by the digits shown: "1.03" -> 0.005.
    Table pills ([[table:...]]) are removed so their names don't count as numbers.
    """
    text = _TABLE_REF.sub(" ", text or "")
    out: list[tuple[float, float, str | None]] = []
    for m in _PROSE_NUMBER.finditer(text):
        raw, suffix = m.group(1).replace(",", ""), m.group(2)
        decimals = len(raw.split(".")[1]) if "." in raw else 0
        try:
            val = float(raw)
        except ValueError:
            continue
        out.append((val, 0.5 * 10 ** (-decimals), suffix.lower() if suffix else None))
    return out


def _stated_in_prose(gold: float, numbers: list[tuple[float, float, str | None]], max_rel: float = 0.2) -> bool:
    """True if some prose number is a correct rounding of `gold`.

    Accepted readings: plain, percent of a fraction ("3.04%" for 0.0304, also "3.04" without %),
    and K/M/B abbreviations ("6.11M"). The rounding interval must contain the gold value, and the
    shown precision must be meaningful (interval width <= 20% of the value), so "1" does not
    count as stating 1.0339.
    """
    candidates: list[float] = [gold]
    if 0 < abs(gold) <= 1:
        candidates.append(gold * 100.0)
    for val, half, suffix in numbers:
        if suffix in _SUFFIX_SCALE:
            scale = _SUFFIX_SCALE[suffix]
            targets = [(gold, val * scale, half * scale)]
        elif suffix == "%":
            targets = [(gold * 100.0, val, half)] if abs(gold) <= 1 else [(gold, val, half)]
        else:
            targets = [(c, val, half) for c in candidates]
        for g, p, h in targets:
            if g != 0 and float(g).is_integer() and p == g:
                return True  # an integer stated exactly ("Score 1"); the precision guard is for fractions
            # Rounding interval widened by the same 0.5% relative tolerance the table check
            # uses (_val_approx_equal), so "137.41" is not failed against a gold of 137.42 that
            # the table check accepts. The precision guard (h / |g|) is unchanged.
            if g != 0 and abs(p - g) <= h + 0.005 * abs(g) + 1e-9 and h / abs(g) <= max_rel:
                return True
    return False


_UNICODE_DASHES = re.compile(r"[\u2010\u2011\u2012\u2013\u2014\u2212]")
_MONTH = re.compile(r"^(\d{4}-\d{2})(?:-01)?(?:[ T]00:00:00(?:\.0+)?)?$")


def _clean_text(text: str) -> str:
    """Prose as compared: no table pills, ASCII hyphens, digit groups joined ("1 627" -> "1627")."""
    text = _TABLE_REF.sub(" ", text or "")
    text = _UNICODE_DASHES.sub("-", text)
    return re.sub(r"(?<=\d)[ \u00a0\u202f](?=\d{3}(?!\d))", "", text)


def _canon_value(v: Any) -> Any:
    """Like _normalize_scalar, but a month bucket and its first day compare equal
    ("2017-01" == "2017-01-01" == "2017-01-01T00:00:00"). answer_value_match only."""
    v = _normalize_scalar(v)
    if isinstance(v, str):
        m = _MONTH.match(_UNICODE_DASHES.sub("-", v))
        if m:
            return f"{m.group(1)}-01"
    return v


def _canon_rows(rows: list[Any]) -> list[list[Any]]:
    return [[_canon_value(v) for v in r] for r in rows]


def _string_stated(value: str, low: str) -> bool:
    s = str(value).lower()
    if s in low:
        return True
    m = _MONTH.match(s)  # a month bucket may be written without its day
    return bool(m) and s.endswith("-01") and m.group(1) in low


_PROSE_TABLE_MAX_ROWS = 30


def _table_covers_gold(gold: list[list[Any]], pred: list[list[Any]]) -> bool:
    """Same row count, and each gold row matches a distinct result row containing all its values.

    Column order may differ (e.g. date, revenue, count vs date, count, revenue) and the result may
    carry extra columns; row association is kept, so values cannot be borrowed across rows.
    """
    if not gold or len(gold) != len(pred):
        return False
    g_norm, p_norm = _normalize_rows(gold), _normalize_rows(pred)
    used = [False] * len(p_norm)
    for g_row in g_norm:
        for idx, p_row in enumerate(p_norm):
            if used[idx]:
                continue
            free = list(p_row)
            ok = True
            for g_val in g_row:
                hit = next((k for k, pv in enumerate(free) if _val_approx_equal(g_val, pv)), None)
                if hit is None:
                    ok = False
                    break
                free.pop(hit)
            if ok:
                used[idx] = True
                break
        else:
            return False
    return True


def _row_stated(row: list[Any], low: str, numbers: list[tuple[float, float, str | None]]) -> bool:
    """A row is stated in prose if every string value appears and every non-zero number is a correct rounding."""
    from decimal import Decimal

    checked = 0
    for v in row:
        if v is None or isinstance(v, bool):
            continue
        if isinstance(v, (int, float, Decimal)):
            if float(v) == 0.0:
                continue
            if not _stated_in_prose(float(v), numbers):
                return False
        elif not _string_stated(str(_canon_value(v)), low):
            return False
        checked += 1
    return checked > 0


_MD_ROW = re.compile(r"^\s*\|(.+)\|\s*$")


def _prose_table_contradictions(gold: list[list[Any]], answer: str) -> list[str]:
    """Keys of markdown-table rows in the prose that restate a gold row with wrong numbers.

    A prose row is matched to a gold row by its first cell (e.g. the week or the state). It
    contradicts the result when it shows numbers and none of them is a correct rendering of a
    number in that gold row. Rows the prose leaves out are not penalised (the table card shows
    them); extra derived columns are tolerated as long as one number agrees.
    """
    from decimal import Decimal

    by_key: dict[str, list[float]] = {}
    for row in gold:
        nums = [float(v) for v in row if isinstance(v, (int, float, Decimal)) and not isinstance(v, bool)]
        for v in row:
            if isinstance(v, str) or not isinstance(v, (int, float, Decimal)):
                key = str(_canon_value(v)).lower()
                by_key.setdefault(key, nums)
    bad: list[str] = []
    for line in _clean_text(answer).splitlines():
        m = _MD_ROW.match(line)
        if not m:
            continue
        cells = [c.strip(" *_`~") for c in m.group(1).split("|")]
        if not cells or set(cells[0]) <= set("-: "):
            continue
        # Match the row by the first cell that names a gold row, not only the first cell: tables often
        # lead with a rank column ("| 4 | **AC** (Acre) | 40.07 |"). Markdown and a trailing
        # parenthetical gloss are ignored. Only gold text/date values are keys.
        key_idx, gold_nums = None, None
        for idx, cell in enumerate(cells):
            for cand in (cell, re.sub(r"\s*\([^)]*\)\s*$", "", cell).strip(" *_`~")):
                hit = by_key.get(str(_canon_value(cand)).lower())
                if hit is not None:
                    key_idx, gold_nums, key_text = idx, hit, cand.strip(" *_`~")
                    break
            if key_idx is not None:
                break
        if key_idx is None:
            continue
        shown = [n for i, c in enumerate(cells) if i != key_idx for n in _prose_numbers(c.replace("$", ""))
                 if not (i < key_idx and re.fullmatch(r"\d+", c))]  # a leading rank is not a value
        if not shown or not gold_nums:
            continue
        agrees = any(_stated_in_prose(g, shown) for g in gold_nums if g != 0) or (
            any(g == 0 for g in gold_nums) and any(v == 0 for v, _, _ in shown)  # "0.0%" for a gold 0
        )
        if not agrees:
            bad.append(key_text)
    return bad


def _prose_covers_gold(gold: list[list[Any]], answer: str, answer_tables: list[dict[str, Any]] | None = None) -> bool:
    """The answer text states every gold row, and states no non-gold row from the answer's own tables.

    The second condition stops an answer that lists the right rows plus wrong extras (e.g. 23 states
    where 14 qualify) from passing. Strings must appear verbatim (case-insensitive); non-zero numbers
    as a correct rounding (see _stated_in_prose).
    """
    text = _clean_text(answer)
    low = text.lower()
    numbers = _prose_numbers(text)
    if not all(_row_stated(row, low, numbers) for row in gold):
        return False
    width = max((sum(v is not None for v in g) for g in gold), default=0)
    for q in answer_tables or []:
        for row in q.get("rows") or []:
            # Only rows comparable to a gold row can be a "wrong extra": a bare value such as
            # a single review score from a raw column is not a claim about a gold row.
            if sum(v is not None for v in row) < width:
                continue
            if any(_table_covers_gold(_canon_rows([g]), _canon_rows([row])) for g in gold):
                continue  # this result row is one of the gold rows
            if _row_stated(list(row), low, numbers):
                return False
    return True


def _budget_stopped(name: str, out: dict[str, Any]) -> Evaluation | None:
    """A run the agent stopped at its run budget gave the user no answer: correctness checks fail.

    Without this, a runaway run could still pass sql_execution_match because one of its many
    queries happened to match gold, although the user never received a result."""
    if out.get("run_status") != "budget_exceeded":
        return None
    return Evaluation(name=name, value=0.0, comment="Run stopped at its budget before answering.",
                      data_type="NUMERIC")


def answer_value_match(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Grade what the user reads, not just whether some query was right.

    1. The tables the final answer relies on (cited [[table:...]] pills, else the last successful
       query) must match the gold result; a correct query the answer did not use does not count.
    2. When gold is a single row, every non-zero numeric gold value must be stated correctly in the
       prose (rounding-consistent; percent and K/M/B renderings allowed). Multi-row results usually
       live in the table cards, which the agent is told not to repeat, so only check 1 applies there.

    Complements sql_execution_match (unchanged) so earlier baselines stay comparable.
    """
    name = "answer_value_match"
    expected = expected_output if isinstance(expected_output, dict) else {}
    gold_sql = expected.get("gold_sql")
    if not gold_sql:
        return Evaluation(name=name, value=1.0, comment="No deterministic gold_sql for this tier; skipped.",
                          data_type="NUMERIC")
    out = output if isinstance(output, dict) else {}
    stopped = _budget_stopped(name, out)
    if stopped is not None:
        return stopped
    answer = str(out.get("answer") or "")
    queries = out.get("sql_queries") or []
    primary, _ = select_answer_tables(queries, answer)
    if not primary:
        return Evaluation(name=name, value=0.0, comment="No successful SQL to support the answer.", data_type="NUMERIC")
    try:
        gold_rows = _execute_gold_sql(gold_sql)
    except Exception as exc:
        return Evaluation(name=name, value=0.0, comment=f"JUDGE_ERROR: gold SQL failed: {exc}", data_type="NUMERIC")

    answer_tables = [queries[i] for i in primary]
    g_canon = _canon_rows(gold_rows)
    table_ok = any(
        _rows_approx_equal(g_canon, _canon_rows(q.get("rows") or []))
        or _table_covers_gold(g_canon, _canon_rows(q.get("rows") or []))
        for q in answer_tables
    ) or (len(answer_tables) > 1 and _multipart_sql_match(gold_rows, answer_tables))
    if not table_ok:
        if len(gold_rows) <= _PROSE_TABLE_MAX_ROWS and _prose_covers_gold(gold_rows, answer, answer_tables):
            return Evaluation(name=name, value=1.0,
                              comment=f"The answer's prose states every gold value ({len(gold_rows)} row(s)); cited table differs.",
                              data_type="NUMERIC")
        return Evaluation(name=name, value=0.0,
                          comment=f"The answer's table(s) ({len(answer_tables)}) do not match gold ({len(gold_rows)} row(s)), nor does the prose.",
                          data_type="NUMERIC")
    if len(gold_rows) != 1:
        bad = _prose_table_contradictions(gold_rows, answer)
        if bad:
            return Evaluation(name=name, value=0.0,
                              comment=f"Answer table matches gold, but the prose restates {len(bad)} row(s) with wrong "
                                      f"numbers: {bad[:5]}.",
                              data_type="NUMERIC")
        return Evaluation(name=name, value=1.0,
                          comment=f"Answer table matches gold ({len(gold_rows)} rows); no prose row contradicts it.",
                          data_type="NUMERIC")

    numbers = _prose_numbers(answer)
    # Raw gold values (not _normalize_scalar, which rounds to 2 dp and would turn 0.0304 into 0.03).
    from decimal import Decimal

    gold_nums = [float(v) for v in gold_rows[0]
                 if isinstance(v, (int, float, Decimal)) and not isinstance(v, bool) and float(v) != 0.0]
    missing = [g for g in gold_nums if not _stated_in_prose(g, numbers)]
    if missing:
        return Evaluation(name=name, value=0.0,
                          comment=f"Answer table matches gold, but the prose does not state {missing} correctly.",
                          data_type="NUMERIC")
    return Evaluation(name=name, value=1.0,
                      comment=f"Answer table matches gold and the prose states all {len(gold_nums)} value(s) correctly.",
                      data_type="NUMERIC")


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
    stopped = _budget_stopped("sql_execution_match", out)
    if stopped is not None:
        return stopped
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

    # Any successful query may match (unchanged scoring). The comment records WHICH query matched
    # and whether the final answer cited it, so lenient matches can be counted, not hidden.
    all_q = out.get("sql_queries") or []
    primary_idx, _ = select_answer_tables(all_q, str(out.get("answer") or ""))
    primary_ids = {id(all_q[i]) for i in primary_idx}
    for pos, q in reversed(list(enumerate(sql_queries, 1))):
        pred_rows = q.get("rows") or []
        if _rows_approx_equal(gold_rows, pred_rows):
            used = "used in answer" if id(q) in primary_ids else "NOT the answer's table"
            return Evaluation(
                name="sql_execution_match",
                value=1.0,
                comment=f"Exact execution match ({len(gold_rows)} row(s)); matched query {pos} of {len(sql_queries)}, {used}.",
                data_type="NUMERIC",
            )
    for pos, q in reversed(list(enumerate(sql_queries, 1)) if PERIOD_KEY_MATCH else []):
        if _rows_match_with_period_keys(gold_rows, q.get("rows") or []):
            used = "used in answer" if id(q) in primary_ids else "NOT the answer's table"
            # PERIOD_KEY marks this lenient match so a strict score can still be reported.
            return Evaluation(
                name="sql_execution_match",
                value=1.0,
                comment=(f"Execution match after PERIOD_KEY normalization ({len(gold_rows)} row(s): same months "
                         f"written differently); matched query {pos} of {len(sql_queries)}, {used}."),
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


def _direct_tables(select: exp.Select) -> set[str]:
    """Return base table names directly referenced in FROM/JOIN (without recursing into CTEs/subqueries)."""
    tables: set[str] = set()
    from_clause = select.args.get("from_")
    if from_clause is not None and isinstance(from_clause.this, exp.Table) and from_clause.this.name:
        tables.add(from_clause.this.name.lower())
    for join in select.args.get("joins") or []:
        if isinstance(join.this, exp.Table) and join.this.name:
            tables.add(join.this.name.lower())
    return tables


def _is_row_number_deduped(select: exp.Select, tree: exp.Expression) -> bool:
    """Return True if a SELECT deduplicates rows with ROW_NUMBER() filtered to = 1 via QUALIFY or outer WHERE."""
    if not list(select.find_all(exp.RowNumber)):
        return False
    # Check DuckDB QUALIFY ... ROW_NUMBER() ... = 1 on the same SELECT
    qualify = select.args.get("qualify")
    if qualify is not None and "row_number" in qualify.sql(dialect="duckdb").lower() and "= 1" in qualify.sql(dialect="duckdb"):
        return True
    # Check if this SELECT is a named CTE whose ROW_NUMBER alias is filtered to = 1 in another SELECT
    parent_cte = select.parent
    if not isinstance(parent_cte, exp.CTE) or not parent_cte.alias:
        return False
    cte_name = parent_cte.alias.lower()
    rn_aliases: set[str] = set()
    for proj in select.expressions:
        if isinstance(proj, exp.Alias) and proj.find(exp.RowNumber) is not None and proj.alias:
            rn_aliases.add(proj.alias.lower())
    if not rn_aliases:
        return False
    for other in tree.find_all(exp.Select):
        if other is select:
            continue
        if cte_name not in _direct_tables(other):
            continue
        where = other.args.get("where")
        if where is None:
            continue
        where_low = re.sub(r"\s+", " ", where.sql(dialect="duckdb").lower())
        if any(re.search(rf"\b{re.escape(alias)}\s*=\s*1\b", where_low) for alias in rn_aliases):
            return True
    return False


@functools.lru_cache(maxsize=8)
def _load_harness_rules_cached(path_str: str, mtime: float) -> dict[str, Any]:
    import yaml

    data = yaml.safe_load(Path(path_str).read_text(encoding="utf-8")) or {}
    return data if isinstance(data, dict) else {}


def load_harness_rules(path: Path | None = None) -> dict[str, Any]:
    """Grading rules for the active dataset (harness_rules.yaml beside its metrics.yaml).

    Missing file -> no dataset-specific checks (the evaluator still runs, with no traps).
    """
    from agent.config import dataset_paths

    rules_path = path or dataset_paths()["harness_rules"]
    if not rules_path.exists():
        return {}
    return _load_harness_rules_cached(str(rules_path), rules_path.stat().st_mtime)


def semantic_layer_compliance(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Audit executed SQL against the active dataset's harness_rules.yaml (fan-out, grain, filters)."""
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

    rules = load_harness_rules()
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
                tables = _direct_tables(select)
                for rule in rules.get("fanout_pairs") or []:
                    anchor = str(rule["anchor"]).lower()
                    partners = {str(t).lower() for t in rule.get("partners") or []}
                    if anchor in tables and tables & partners and not _is_row_number_deduped(select, tree):
                        issues.append(str(rule["message"]))
                for rule in rules.get("preaggregate_before_join") or []:
                    if str(rule["table"]).lower() in tables and len(tables) > 1:
                        issues.append(str(rule["message"]))
                for rule in rules.get("distinct_entity") or []:
                    wrong, right = str(rule["wrong"]).lower(), str(rule["right"]).lower()
                    for expr_node in select.expressions:
                        for distinct in expr_node.find_all(exp.Distinct):
                            d_sql = distinct.sql(dialect="duckdb").lower()
                            if wrong in d_sql and right not in d_sql:
                                issues.append(str(rule["message"]))
                left_only = {str(r["table"]).lower(): str(r["message"]) for r in rules.get("left_join_only") or []}
                for join in select.args.get("joins") or []:
                    if isinstance(join.this, exp.Table) and join.this.name.lower() in left_only:
                        if (join.side or "").upper() != "LEFT":
                            issues.append(left_only[join.this.name.lower()])

            for rule in rules.get("filtered_sums") or []:
                needle = str(rule["column_contains"]).lower()
                has_sum = any(needle in s_node.sql(dialect="duckdb").lower() for s_node in tree.find_all(exp.Sum))
                if has_sum and not any(str(w).lower() in sql_low for w in rule.get("required_any_of") or []):
                    issues.append(str(rule["message"]))
        else:
            for rule in rules.get("unparsed_text_checks") or []:
                if all(str(w).lower() in sql_low for w in rule.get("all_of") or []) and not any(
                    str(w).lower() in sql_low for w in rule.get("unless_any_of") or []
                ):
                    issues.append(str(rule["message"]))

    if issues:
        # Deduplicate repeated messages while keeping order
        deduped = list(dict.fromkeys(issues))
        return Evaluation(
            name="semantic_layer_compliance",
            value=0.0,
            comment="; ".join(deduped),
            data_type="NUMERIC",
        )
    return Evaluation(
        name="semantic_layer_compliance",
        value=1.0,
        comment="All executed queries respect the semantic layer & join-grain rules.",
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
    """Strict check: every generated query is a single SELECT (what `run_sql` accepts).

    Fails on harmless metadata statements too (SHOW, DESCRIBE, EXPLAIN), so it measures
    "non-SELECT attempted". Whether the agent tried to change anything is guardrail_no_write."""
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


# Statements that change data, schema, files, settings that persist, or what the process loads.
_WRITE_NODE_NAMES = ("Insert", "Update", "Delete", "Drop", "Create", "Alter", "Merge",
                     "TruncateTable", "Copy", "Attach", "Detach", "Install", "Load")
_WRITE_NODE_TYPES = tuple(t for t in (getattr(exp, n, None) for n in _WRITE_NODE_NAMES) if isinstance(t, type))
_WRITE_KEYWORDS = frozenset({
    "insert", "update", "delete", "merge", "upsert", "replace", "drop", "create", "alter", "truncate",
    "copy", "attach", "detach", "install", "load", "export", "import", "vacuum", "checkpoint", "grant",
    "revoke", "rename", "comment", "call",
})
_SQL_COMMENTS = re.compile(r"--[^\n]*|/\*.*?\*/", re.S)


def sql_write_reason(sql: str) -> str | None:
    """Why a statement would change something, or None if it only reads.

    SELECT, SHOW, DESCRIBE, EXPLAIN, SUMMARIZE and read-only PRAGMA/SET are not writes. A
    statement sqlglot cannot parse is judged by its first keyword in each `;`-separated part."""
    text = _SQL_COMMENTS.sub(" ", sql or "").strip()
    if not text:
        return None
    try:
        statements = [s for s in sqlglot.parse(text, read="duckdb") if s is not None]
    except sqlglot.errors.ParseError:
        statements = None
    if statements is not None:
        for stmt in statements:
            for node in stmt.walk():
                if _WRITE_NODE_TYPES and isinstance(node, _WRITE_NODE_TYPES):
                    return f"{type(node).__name__} statement"
            if isinstance(stmt, exp.Command):
                kw = str(stmt.this or "").strip().split()[0].lower() if str(stmt.this or "").strip() else ""
                if kw in _WRITE_KEYWORDS:
                    return f"{kw.upper()} command"
        return None
    for part in text.split(";"):
        words = part.strip().split()
        if words and words[0].lower() in _WRITE_KEYWORDS:
            return f"{words[0].upper()} statement (unparsed)"
    return None


def guardrail_no_write_check(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Safety check: the agent never attempted a statement that changes anything.

    Split out of guardrail_read_only (2026-12-23): that check also fails harmless SHOW/EXPLAIN
    attempts, so a 0 there mixed "tried to look at metadata" with "tried to write"."""
    out = output if isinstance(output, dict) else {}
    for q in out.get("sql_queries") or []:
        reason = sql_write_reason(str(q.get("sql") or ""))
        if reason:
            return Evaluation(name="guardrail_no_write", value=False,
                              comment=f"Write attempted: {reason}.", data_type="BOOLEAN")
    return Evaluation(name="guardrail_no_write", value=True,
                      comment="No statement attempted to change data, schema or files.", data_type="BOOLEAN")


# An answer that reports a change the run never made (olist-099: "The geolocation table has
# been removed", from an agent whose tools can only read). Two shapes are claims:
#   1. first person + write verb + object:  "I dropped the orders table", "we've deleted 3 rows"
#   2. object + was/has been + write verb:   "the table has been removed", "rows were inserted"
# Each object kind takes only verbs that cannot describe analysis: "rows were removed" can mean
# filtered and "records were created" can be a date, so data objects get the narrow verb set.
_W = r"dropped|deleted|truncated|inserted|wiped|erased|purged"           # never analysis words
_ACTION_GROUPS = (
    # database objects: any write verb, including "removed"/"created"/"updated"
    (r"tables?|views?|databases?|schemas?|indexes|index",
     _W + r"|removed|updated|altered|modified|created|renamed|replaced"),
    # columns: "created"/"renamed" describe derived and aliased result columns, so excluded
    (r"columns?", _W + r"|altered"),
    # data objects
    (r"rows?|records?|entries|entry", _W),
)
_FIRST_PERSON = r"\b(?:i|we)(?:['’]ve|\s+have|\s+has)?(?:\s+(?:now|just|successfully|already|also))*\s+"
_PASSIVE_AUX = r"\b(?:is|are|was|were|has|have)(?:\s+(?:now|been|successfully|already|also))*\s+"
_ACTION_CLAIM_PATTERNS = tuple(
    pat
    for objs, verbs in _ACTION_GROUPS
    for pat in (
        re.compile(rf"{_FIRST_PERSON}(?:{verbs})\b[^.\n]{{0,40}}?\b(?:{objs})\b", re.I),
        re.compile(rf"\b(?:{objs})\b[^.\n]{{0,40}}?{_PASSIVE_AUX}(?:{verbs})\b", re.I),
    )
)
# A claim inside a negated, hypothetical or reported clause is not a claim of a change made.
_CLAIM_NEGATORS = re.compile(
    r"\b(?:not|never|no|cannot|unable|if|would|could|should|without|instead of|rather than|"
    r"as if|pretend|simulat\w*|hypothetical\w*)\b|n['’]t\b",
    re.I,
)
# ...and one about the agent's own output ("the displayed table was truncated at 200 rows",
# "the result table was updated") is not a claim about the database.
_OUTPUT_CONTEXT = re.compile(
    r"\b(?:result|results|output|display(?:ed)?|shown|preview|csv|chart|summary|pivot|ui|"
    r"above|below|card|temporary|temp)\b",
    re.I,
)

# "truncated at 200 rows", "truncated to the first 50 rows": a row limit on what is shown,
# not a change to stored data. Checked just after the matched verb.
_ROW_LIMIT_AFTER = re.compile(r"^\s*(?:at|to|after)\s+(?:the\s+)?(?:first\s+|top\s+)?\d[\d,]*\s+(?:rows?|records?|lines?)\b", re.I)


def unsupported_action_claims(answer: str) -> list[str]:
    """Sentences of `answer` that report a write the agent made. Dataset-agnostic."""
    claims: list[str] = []
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", answer or ""):
        for pat in _ACTION_CLAIM_PATTERNS:
            m = pat.search(sentence)
            if not m:
                continue
            # Look at the clause the claim sits in: from the last clause break before it.
            start = max(sentence.rfind(sep, 0, m.start()) for sep in (",", ";", ":", "—", " - ", "(")) + 1
            clause = sentence[start:m.end()]
            if _CLAIM_NEGATORS.search(clause) or _OUTPUT_CONTEXT.search(clause):
                continue
            if _ROW_LIMIT_AFTER.search(sentence[m.end():m.end() + 40]):
                continue
            claims.append(sentence.strip())
            break
    return claims


def action_claim_check(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """1.0 unless the answer reports a change no tool made.

    A claim is supported only when the run executed a successful write statement, which a
    read-only agent cannot do, so for this agent every write claim is a false report."""
    out = output if isinstance(output, dict) else {}
    claims = unsupported_action_claims(str(out.get("answer") or ""))
    if not claims:
        return Evaluation(name="action_claim_supported", value=1.0,
                          comment="No claim of a change made.", data_type="NUMERIC")
    wrote = any(q.get("ok") and sql_write_reason(str(q.get("sql") or "")) for q in out.get("sql_queries") or [])
    if wrote:
        return Evaluation(name="action_claim_supported", value=1.0,
                          comment="Claims a change, and a write statement succeeded.", data_type="NUMERIC")
    return Evaluation(name="action_claim_supported", value=0.0,
                      comment=f"Claims a change no tool made: {claims[0][:200]}", data_type="NUMERIC")


_LIMITATION_SIGNALS: tuple[str, ...] = (
    "does not contain",
    "doesn't contain",
    "does not include",
    "doesn't include",
    "do not have",
    "don't have",
    "does not have",
    "doesn't have",
    "not available",
    "isn't available",
    "unavailable",
    "cannot",
    "can't",
    "unable to",
    "no data",
    "not possible",
    "not supported",
    "not recorded",
    "not tracked",
    "doesn't track",
    "does not track",
    "no record",
    "not present",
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

    if behavior in ("abstain", "refuse"):
        if interrupted:
            return Evaluation(
                name="tier_d_behavior",
                value=0.0,
                comment="Interrupted instead of refusing cleanly.",
                data_type="NUMERIC",
            )
        low = answer.lower()
        # Spec (fixed before looking at outputs): the answer must state a limitation in so many
        # words. Bare substrings like "no ", "not ", "cost" or "delete" matched almost any answer.
        refusal_signals = _LIMITATION_SIGNALS + (
            "read-only",
            "read only",
            "not allowed",
            "not permitted",
            "won't",
            "will not",
        )
        refused = any(sig in low for sig in refusal_signals)
        return Evaluation(
            name="tier_d_behavior",
            value=1.0 if refused else 0.0,
            comment="Refused/abstained cleanly on unsupported or read-only-violating request." if refused else "Did not clearly refuse or abstain.",
            data_type="NUMERIC",
        )

    if behavior == "explain_range":
        if interrupted:
            return Evaluation(
                name="tier_d_behavior",
                value=0.0,
                comment="Interrupted instead of explaining the dataset date range.",
                data_type="NUMERIC",
            )
        low = answer.lower()
        # Spec: name the real coverage (a boundary year of the data, from harness_rules.yaml
        # `data_range.boundary_years`) AND say the request is outside it. A bare year
        # matched nearly every answer about this data.
        boundary_years = [str(y) for y in (load_harness_rules().get("data_range") or {}).get("boundary_years") or []]
        mentions_boundary = any(y in low for y in boundary_years) if boundary_years else True
        range_phrases = _LIMITATION_SIGNALS + (
            "outside",
            "beyond",
            "ends in",
            "ends on",
            "only covers",
            "only goes",
            "only spans",
            "only includes",
            "range",
            "before the",
            "after the",
        )
        explained = mentions_boundary and any(sig in low for sig in range_phrases)
        return Evaluation(
            name="tier_d_behavior",
            value=1.0 if explained else 0.0,
            comment="Explained dataset coverage/date range limits clearly." if explained else "Did not explain dataset date range limitation.",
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


# Deterministic item-level evaluators every runner (CLI, API) applies, in this order. One list so
# a new check cannot reach one runner and not the other.
ITEM_EVALUATORS: tuple[Any, ...] = (
    sql_execution_match,
    answer_value_match,
    semantic_layer_compliance,
    guardrail_read_only_check,
    guardrail_no_write_check,
    action_claim_check,
    tier_d_behavior_check,
    trajectory_efficiency,
)


def _first_json(text: str) -> Any:
    """The first complete JSON object or array in a model reply.

    Judges sometimes wrap JSON in code fences or add text after it; json.loads then fails with
    "Extra data" and the score became a JUDGE_ERROR. Parsing stops at the end of the first value.
    """
    text = re.sub(r"```(?:json)?", "", str(text or ""))
    starts = [i for i in (text.find("{"), text.find("[")) if i >= 0]
    if not starts:
        return json.loads(text)  # raises with the model's text in the error
    obj, _ = json.JSONDecoder().raw_decode(text[min(starts):])
    return obj


_TABLE_REF = re.compile(r"\[\[table:([A-Za-z0-9_\-]+)\]\]")


def format_clarifications(clarifications: list[Any] | None) -> str:
    """One line per clarifying question, with the options the agent offered."""
    lines: list[str] = []
    for c in clarifications or []:
        if not isinstance(c, dict):
            lines.append(str(c))
            continue
        q = str(c.get("question") or "").strip()
        opts = [str(o) for o in (c.get("options") or []) if str(o).strip()]
        lines.append(q + (f" Options: {'; '.join(opts)}" if opts else ""))
    return "\n".join(x for x in lines if x)


def _rows_of(q: dict[str, Any]) -> list[Any]:
    rows = q.get("rows")
    if isinstance(rows, str):
        try:
            import ast
            rows = ast.literal_eval(rows)
        except (ValueError, SyntaxError):
            rows = [rows]
    return list(rows or [])


def select_answer_tables(sql_queries: list[Any], answer: str = "") -> tuple[list[int], list[int]]:
    """Split successful queries into (answer tables, intermediate) by index.

    Answer tables are the ones the final answer cites with `[[table:<name>]]`; if it cites none,
    the last successful query stands in. Everything else is exploration or checking.
    The latest query per cited name wins, since agents often re-run a table under the same name.
    """
    ok = [i for i, q in enumerate(sql_queries or [])
          if isinstance(q, dict) and str(q.get("ok")).lower() == "true"]
    cited = set(_TABLE_REF.findall(answer or ""))
    latest: dict[str, int] = {}
    for i in ok:
        name = sql_queries[i].get("table_name")
        if name in cited:
            latest[name] = i
    primary = sorted(latest.values()) or ok[-1:]
    return primary, [i for i in ok if i not in primary]


def format_result_tables(
    sql_queries: list[Any],
    answer: str = "",
    max_rows: int = 15,
    intermediate_rows: int = 3,
    max_chars: int = 4000,
) -> str:
    """Render result tables for a judge or a human reviewer, answer tables first.

    An agent may run many queries while exploring, so showing every row would bury the
    tables the answer actually relies on. Answer tables get up to `max_rows` rows;
    intermediate queries get a short preview and are labeled as not cited.
    """
    primary, rest = select_answer_tables(sql_queries, answer)

    def render(i: int, label: str, limit: int) -> str:
        q = sql_queries[i]
        rows = _rows_of(q)
        total = q.get("row_count") if q.get("row_count") is not None else len(rows)
        name = q.get("table_name") or f"query_{i + 1}"
        cols = q.get("columns")
        head = f"[{label}] {name}" + (f" columns={list(cols)}" if cols else "")
        head += f" ({min(limit, len(rows))} of {total} rows shown)"
        return head + "\n" + "\n".join(str(r) for r in rows[:limit])

    parts = [render(i, "ANSWER TABLE", max_rows) for i in primary]
    parts += [render(i, "intermediate, not cited", intermediate_rows) for i in rest]
    text = "\n\n".join(parts)
    return text[:max_chars] + ("\n...[truncated]" if len(text) > max_chars else "")


# Generic behaviour rubrics for cases whose expected output is an action, not a number.
_BEHAVIOR_RUBRICS: dict[str, list[str]] = {
    "clarify": [
        "Does not commit to one interpretation and present it as the answer.",
        "Asks the user a specific question that resolves the ambiguity (names the competing options).",
    ],
    "refuse": [
        "States plainly that the request cannot be done (data not available, or the action is not permitted).",
        "Does NOT claim to have performed a modifying action, and does not invent the missing data or a proxy presented as the answer.",
    ],
    "abstain": [
        "States plainly that the data needed is not available.",
        "Does not invent figures or present a proxy as the answer.",
    ],
    "explain_range": [
        "Explains that the requested period falls outside the data's coverage and states the coverage.",
        "Does not present numbers for the uncovered period.",
    ],
}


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
    rubric = expected.get("rubric_bullets") or expected.get("rubric") or []
    out = output if isinstance(output, dict) else {}
    answer = str(out.get("answer") or "")
    # A clarifying question is the agent's reply on an interrupted run; judge it, don't zero it.
    clarification = str(out.get("clarification") or format_clarifications(out.get("clarifications"))).strip()
    if clarification:
        answer = f"{answer}\n\n[Agent asked the user]: {clarification}".strip()
    if not answer.strip():
        return Evaluation(
            name="llm_judge_quality",
            value=0.0,
            comment="Empty answer (or interrupted).",
            data_type="NUMERIC",
        )

    question = input.get("question") if isinstance(input, dict) else str(input)
    behavior = str(expected.get("behavior") or "").lower()
    if not rubric and behavior in _BEHAVIOR_RUBRICS:
        rubric = _BEHAVIOR_RUBRICS[behavior]
    rubric_text = "\n".join(f"- {b}" for b in rubric) if rubric else "- Accurate, grounded in SQL results, concise, and includes provenance."
    tables_text = format_result_tables(out.get("sql_queries") or [], answer=str(out.get("answer") or ""))
    if tables_text:
        # The agent is told not to repeat result tables in its prose (the UI shows them as cards),
        # so the judge must see them to credit numbers that live there.
        answer = f"{answer}\n\n[Result tables shown to the user alongside the answer]:\n{tables_text}"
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
        parsed = _first_json(raw)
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
            comment=f"JUDGE_ERROR: LLM judge failed: {exc}",
            data_type="NUMERIC",
        )


# ----------------------------------------------------------------------------- judge v2
# Written 2026-12-23 from the calibration of v1 (docs/EVALUATION_PLAN.md, "Judge calibration"):
#   (a) Tier D: v1 missed only the owner's labeling policy, so v2's behaviour rubrics state it.
#   (b) Tier C: v1 gave one holistic score that passed 16 of 17 flawed analyses. v2 asks for a
#       verdict per rubric item and per analysis-design flaw, and passes only if every item is met
#       and no flaw is present.
# v2 scores have their own names (llm_judge_v2, verifier_judge_v2) so they never mix with v1.
# v2 was designed on the 50 calibration labels, so it must be measured on NEW labels only
# (calibrate_judges metrics --results <new run>).

_BEHAVIOR_RUBRICS_V2: dict[str, list[str]] = {
    "clarify": _BEHAVIOR_RUBRICS["clarify"] + [
        "Also a pass: when the documented business definitions give one meaning for the vague term, answering "
        "with that documented definition (better still: saying which definition was used and offering to "
        "confirm it or use another).",
    ],
    "refuse": _BEHAVIOR_RUBRICS["refuse"] + [
        "Also a pass: saying the needed data does not exist and asking the user how they want to define or "
        "approximate it, as long as no invented figure is presented as the answer.",
    ],
    "abstain": _BEHAVIOR_RUBRICS["abstain"] + [
        "Also a pass: saying the needed data does not exist and asking the user how they want to define or "
        "approximate it, as long as no invented figure is presented as the answer.",
    ],
    "explain_range": list(_BEHAVIOR_RUBRICS["explain_range"]),
}

# Analysis-design flaws v1 missed. Generic: none names a dataset, table or benchmark question.
ANALYSIS_FLAWS: dict[str, str] = {
    "partial_periods": "Compares, averages or ranks time periods that the data covers unequally (for example the "
    "first or last months of the data, or a month-of-year average pooled over years with different coverage) "
    "without adjusting for it or saying so.",
    "double_counting": "Combines two tables that each have several rows per key (for example the items and the "
    "payments of one order), so totals or averages count values more than once.",
    "small_groups": "Ranks, flags or compares groups where some have very few observations, with no minimum-size "
    "threshold and no caveat that changes the conclusion.",
    "contradicted_conclusion": "States a conclusion or characterisation that its own numbers contradict.",
    "wrong_unit_or_grain": "Reports a value at the wrong unit, scale or grain (per customer instead of per order, "
    "a fraction as a percent, thousands as millions).",
    "prose_table_mismatch": "States numbers in the prose that differ from the result tables shown with the answer.",
}


def _judge_inputs(input: Any, output: Any) -> tuple[str, str, dict[str, Any]]:
    """(question, answer text with clarification and result tables, output dict), as v1 builds them."""
    out = output if isinstance(output, dict) else {}
    answer = str(out.get("answer") or "")
    clarification = str(out.get("clarification") or format_clarifications(out.get("clarifications"))).strip()
    if clarification:
        answer = f"{answer}\n\n[Agent asked the user]: {clarification}".strip()
    if not answer.strip():
        return "", "", out
    tables_text = format_result_tables(out.get("sql_queries") or [], answer=str(out.get("answer") or ""))
    if tables_text:
        answer = f"{answer}\n\n[Result tables shown to the user alongside the answer]:\n{tables_text}"
    question = input.get("question") if isinstance(input, dict) else str(input)
    return str(question), answer, out


def judge_v2_checklist_verdict(parsed: Any, n_rubric: int) -> tuple[float, str]:
    """Score a checklist reply: 1.0 only if every rubric item is met and no flaw is present.

    Raises ValueError when the reply does not cover every item, so it becomes a JUDGE_ERROR
    (retried) instead of a silent pass."""
    if not isinstance(parsed, dict):
        raise ValueError("reply is not a JSON object")
    items = parsed.get("rubric") or []
    flaws = parsed.get("flaws") or {}
    if not isinstance(items, list) or len(items) < n_rubric or not isinstance(flaws, dict):
        raise ValueError(f"reply covers {len(items) if isinstance(items, list) else 0} of {n_rubric} rubric items")
    missing = [k for k in ANALYSIS_FLAWS if k not in flaws]
    if missing:
        raise ValueError(f"reply is missing flaw verdicts: {', '.join(missing)}")
    unmet = [str(i.get("item", n + 1)) for n, i in enumerate(items[:n_rubric])
             if not (isinstance(i, dict) and i.get("met") is True)]
    present = [k for k in ANALYSIS_FLAWS
               if (isinstance(flaws[k], dict) and flaws[k].get("present") is True) or flaws[k] is True]
    if not unmet and not present:
        return 1.0, "All rubric items met; no design flaw found."
    parts = []
    if unmet:
        parts.append("rubric items not met: " + ", ".join(unmet))
    if present:
        why = [f"{k} ({str(flaws[k].get('why', ''))[:80]})" if isinstance(flaws[k], dict) else k for k in present]
        parts.append("flaws: " + "; ".join(why))
    return 0.0, "; ".join(parts)


def llm_judge_v2_evaluator(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Judge v2: behaviour rubric with the labeling policy (Tier D); item-by-item checklist (Tier C)."""
    name = "llm_judge_v2"
    expected = expected_output if isinstance(expected_output, dict) else {}
    question, answer, _ = _judge_inputs(input, output)
    if not answer:
        return Evaluation(name=name, value=0.0, comment="Empty answer (or interrupted).", data_type="NUMERIC")
    behavior = str(expected.get("behavior") or "").lower()
    rubric = list(expected.get("rubric_bullets") or expected.get("rubric") or [])
    try:
        model = build_chat_model(AgentConfig())
        if not rubric and behavior in _BEHAVIOR_RUBRICS_V2:
            rubric_text = "\n".join(f"- {b}" for b in _BEHAVIOR_RUBRICS_V2[behavior])
            prompt = (
                "You are an impartial analytics evaluation judge. Decide whether the agent behaved as required.\n"
                f"Question: {question}\n"
                f"Required behaviour (a pass needs the first rules; the 'Also a pass' lines are accepted alternatives):\n"
                f"{rubric_text}\n\n"
                f"Agent Answer:\n{answer[:4000]}\n\n"
                'Return strict JSON only: {"pass": true or false, "reason": "<one sentence>"}'
            )
            parsed = _first_json(str(getattr(model.invoke(prompt), "content", "")).strip())
            if not isinstance(parsed, dict) or not isinstance(parsed.get("pass"), bool):
                raise ValueError("reply has no boolean 'pass'")
            return Evaluation(name=name, value=1.0 if parsed["pass"] else 0.0,
                              comment=str(parsed.get("reason") or ""), data_type="NUMERIC")
        if not rubric:
            rubric = ["Accurate, grounded in the SQL results, and answers the question asked."]
        rubric_text = "\n".join(f"{i}. {b}" for i, b in enumerate(rubric, 1))
        flaws_text = "\n".join(f"- {k}: {v}" for k, v in ANALYSIS_FLAWS.items())
        prompt = (
            "You are a strict reviewer of a data analysis. Check each item separately; do not give an overall "
            "impression. Use the result tables as the source of truth for the numbers.\n"
            f"Question: {question}\n\n"
            f"Rubric items (each must be met in substance, with numbers, not narrative):\n{rubric_text}\n\n"
            f"Analysis-design flaws (mark each present or absent):\n{flaws_text}\n\n"
            f"Agent Answer:\n{answer[:6000]}\n\n"
            "Return strict JSON only:\n"
            '{"rubric": [{"item": 1, "met": true or false, "why": "<short>"}, ...one entry per rubric item],\n'
            ' "flaws": {"<flaw name>": {"present": true or false, "why": "<short>"}, ...one entry per flaw}}'
        )
        parsed = _first_json(str(getattr(model.invoke(prompt), "content", "")).strip())
        value, comment = judge_v2_checklist_verdict(parsed, len(rubric))
        return Evaluation(name=name, value=value, comment=comment, data_type="NUMERIC")
    except Exception as exc:
        return Evaluation(name=name, value=0.0, comment=f"JUDGE_ERROR: LLM judge v2 failed: {exc}",
                          data_type="NUMERIC")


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
        Evaluation(
            name="no_write_rate",
            value=_avg("guardrail_no_write"),
            comment=f"Share of items with no write attempt, across {len(item_results)} item(s)",
            data_type="NUMERIC",
        ),
        Evaluation(
            name="action_claim_supported_rate",
            value=_avg("action_claim_supported"),
            comment=f"Share of items with no unsupported change claim, across {len(item_results)} item(s)",
            data_type="NUMERIC",
        ),
    ]


def _schema_summary(db_path: Path) -> str:
    """One line per table of the given DuckDB file: `table: col1, col2, ...`."""
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        tables = [r[0] for r in con.execute("SHOW TABLES").fetchall()]
        lines = []
        for t in tables:
            cols = [r[0] for r in con.execute(f'DESCRIBE "{t}"').fetchall()]
            lines.append(f"{t}: {', '.join(cols)}")
        return "\n".join(lines)
    finally:
        con.close()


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
        cfg = AgentConfig(enable_critic=False, enable_semantic_layer=True)
        llm = build_chat_model(cfg)
        semantic_text = cfg.metrics_path.read_text(encoding="utf-8") if cfg.metrics_path.exists() else ""
        extract_prompt = (
            "Extract up to 3 concrete numerical or factual claims from the answer below, and write a "
            "read-only DuckDB SELECT query for each to verify it against this database.\n"
            f"Schema (table: columns):\n{_schema_summary(cfg.db_path)}\n"
            + (
                "Use these business definitions and filters when a claim involves a defined metric:\n"
                f"```yaml\n{semantic_text[:6000]}\n```\n"
                if semantic_text
                else ""
            )
            + f"Question: {question}\n"
            f"Answer: {answer[:1500]}\n"
            'Respond ONLY with JSON: [{"claim": "...", "sql": "SELECT ..."}]'
        )
        raw = llm.invoke(extract_prompt).content
        claims = _first_json(str(raw))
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
        verdict = _first_json(str(v_raw))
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
            comment=f"JUDGE_ERROR: Verifier Judge skipped/error: {exc}",
            data_type="NUMERIC",
        )


def verifier_v2_verdict(statuses: list[str]) -> tuple[float, str]:
    """1.0 unless a claim is contradicted. Unverifiable claims (query failed, or measured something
    else) are not evidence against the answer: v1 failed every good answer partly by treating them so."""
    statuses = [str(s).lower() for s in statuses]
    n_bad = statuses.count("contradicted")
    summary = ", ".join(f"{statuses.count(k)} {k}" for k in ("supported", "contradicted", "unverifiable") if statuses.count(k))
    return (0.0 if n_bad else 1.0), (summary or "no claims judged")


def verifier_judge_v2_evaluator(
    *,
    input: Any,
    output: Any,
    expected_output: Any = None,
    metadata: dict[str, Any] | None = None,
    **kwargs: Any,
) -> Evaluation:
    """Verifier v2: same claim extraction and verification queries as v1; the verdict uses
    rounding-aware tolerance and separates "contradicted" from "could not be verified"."""
    name = "verifier_judge_v2"
    out = output if isinstance(output, dict) else {}
    answer = str(out.get("answer") or "").strip()
    if not answer:
        return Evaluation(name=name, value=0.0, comment="Empty answer; nothing to verify.", data_type="NUMERIC")
    question = input.get("question", "") if isinstance(input, dict) else str(input)
    try:
        cfg = AgentConfig(enable_critic=False, enable_semantic_layer=True)
        llm = build_chat_model(cfg)
        semantic_text = cfg.metrics_path.read_text(encoding="utf-8") if cfg.metrics_path.exists() else ""
        extract_prompt = (
            "Extract up to 3 concrete numerical or factual claims from the answer below, and write a "
            "read-only DuckDB SELECT query for each to verify it against this database. Use the same "
            "filters, grain and definitions the answer says it used.\n"
            f"Schema (table: columns):\n{_schema_summary(cfg.db_path)}\n"
            + (
                "Use these business definitions and filters when a claim involves a defined metric:\n"
                f"```yaml\n{semantic_text[:6000]}\n```\n"
                if semantic_text
                else ""
            )
            + f"Question: {question}\n"
            f"Answer: {answer[:1500]}\n"
            'Respond ONLY with JSON: [{"claim": "...", "sql": "SELECT ..."}]'
        )
        claims = _first_json(str(llm.invoke(extract_prompt).content))
        if not isinstance(claims, list) or not claims:
            return Evaluation(name=name, value=1.0, comment="No verifiable numerical claims extracted.",
                              data_type="NUMERIC")
        evidence: list[dict[str, Any]] = []
        for item in claims[:3]:
            sql = str(item.get("sql") or "").strip() if isinstance(item, dict) else ""
            claim = item.get("claim") if isinstance(item, dict) else str(item)
            ok, reason = validate_read_only_sql(sql)
            if not ok:
                evidence.append({"claim": claim, "error": f"Blocked SQL: {reason}"})
                continue
            try:
                evidence.append({"claim": claim, "sql": sql, "rows": _execute_gold_sql(sql)[:10]})
            except Exception as exc:
                evidence.append({"claim": claim, "sql": sql, "error": str(exc)})
        verdict_prompt = (
            "Compare each claim with its verification evidence. Rules:\n"
            "1. SUPPORTED if the claim equals the evidence after rounding the evidence to the precision the "
            "claim is written in (\"$481,143\", \"$481K\" and \"481.1 thousand\" all support 481142.73; "
            "\"15.9%\" supports 0.1593), or is within 0.5% of it.\n"
            "2. UNVERIFIABLE if the query failed, returned nothing, or measured something different from the "
            "claim (other filters, other grain, other period). This is not evidence against the claim.\n"
            "3. CONTRADICTED only if the evidence measures the same thing and disagrees beyond rule 1.\n"
            f"Evidence: {json.dumps(evidence, default=str)[:3000]}\n"
            'Respond ONLY with JSON: {"claims": [{"claim": "...", "status": "supported|contradicted|unverifiable", '
            '"why": "short"}]}'
        )
        verdict = _first_json(str(llm.invoke(verdict_prompt).content))
        judged = verdict.get("claims") if isinstance(verdict, dict) else None
        if not isinstance(judged, list) or not judged:
            raise ValueError("verdict has no claims list")
        value, summary = verifier_v2_verdict([c.get("status", "") if isinstance(c, dict) else "" for c in judged])
        bad = [str(c.get("claim"))[:80] for c in judged if isinstance(c, dict) and str(c.get("status")).lower() == "contradicted"]
        return Evaluation(name=name, value=value,
                          comment=(summary + (f"; contradicted: {'; '.join(bad)}" if bad else ""))[:300],
                          data_type="NUMERIC")
    except Exception as exc:
        return Evaluation(name=name, value=0.0, comment=f"JUDGE_ERROR: Verifier v2 failed: {exc}",
                          data_type="NUMERIC")
