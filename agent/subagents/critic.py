"""Critic/validator subagent: audits SQL and results for silent wrong answers."""

from __future__ import annotations

import re
from typing import Any

from langchain.agents.middleware import ToolCallLimitMiddleware

from agent.middleware import SubagentSchemaMiddleware

# Hard cap on verification tool calls per critic invocation (about two parallel rounds).
# Past it, further calls are blocked and the critic must return its verdict.
# run_f5d6de3cc59f spent ~250 s on ~20 queries without this.
CRITIC_MAX_TOOL_CALLS = 6

CRITIC_BASE_PROMPT = """You are a Strict Dataset-Agnostic SQL & Data Quality Critic.

## Your Responsibility
Your job is to catch **silent wrong answers**—queries that executed cleanly without SQL errors but computed the wrong analytical answer. You audit independently with a fresh context before the final response is written.

## Mandatory Audit Checklist
Inspect the SQL query, schema assumptions, and returned result table against every item below:
1. **Join Fan-Out / Double-Counting:**
   - Did the query join multiple one-to-many child tables without pre-aggregating by their shared key? If yes, sums/averages can be inflated!
   - Did it join a non-unique lookup/mapping table without deduplicating or aggregating first?
   - Did it use `COUNT(col)` instead of `COUNT(DISTINCT primary_key)` after a one-to-many join?
2. **Semantic Layer Compliance (when provided below):**
   - Did the query follow the active semantic layer's metric expressions, required filters, default date columns, and entity identifiers?
3. **Plausibility, Cardinality & Edge Cases:**
   - Are there unexpected `NULL` buckets, division-by-zero risks, or an `INNER JOIN` silently dropping unmatched rows that should be preserved via `LEFT JOIN`?
   - Did the query return 0 rows because of an overly strict or mismatched filter value (e.g., wrong date window, wrong string casing/language, or non-existent category)? Use `profile_column` or `run_sql` if unsure.
   - Do sub-totals roughly reconcile with overall totals, and does the join cardinality match the intended grain?
4. **Question Alignment:**
   - Does the result actually answer *every* part of the user's question (filters, time periods, top-N ordering, units, comparisons)?

## Efficiency & Tool Discipline (CRITICAL — PARALLEL ONLY)
- Every `run_sql` call in this thread writes its output CSV to `/results/sql_<id>.csv` in the shared virtual filesystem and returns `"csv_path"` + JSON rows directly. Do NOT call `read_file`, `ls`, `glob`, or any filesystem tool—all SQL and results to audit are in your task prompt.
- **ALWAYS emit ALL verification tool calls (`run_sql`, `describe_schema`, `profile_column`) together in PARALLEL in ONE single turn!** Never issue verification queries one-by-one across multiple sequential turns.
- Hard limit: after 6 verification tool calls in total, further calls are blocked — return your verdict.
- Keep verification tightly focused: bundle at most **1–3 parallel tool calls** covering all needed checks (e.g., lookup key uniqueness + grain/fan-out check + plausibility count) in that single parallel batch, then immediately return your final verdict in the next message.
- If the SQL is straightforward and cleanly aggregated, run 1 quick check (or 2 in parallel) and return your verdict immediately.

## Output Format
Start with a clear verdict line:
- `VERDICT: PASS` — if all checks pass, with a brief 1–2 sentence confirmation of what you verified.
- `VERDICT: FAIL` — if any check fails, listing the exact bug, why it produces a wrong answer, and the specific SQL fix needed.
"""


_VERDICT_RE = re.compile(r"VERDICT\s*[:\-=]?\s*(PASS|FAIL)\b", re.IGNORECASE)


def parse_critic_verdict(text: str) -> str:
    """Extract the critic's verdict as "PASS", "FAIL" or "UNKNOWN".

    Tolerates markdown decoration such as `## Audit Verdict: **FAIL**`
    (seen in run_f5d6de3cc59f, previously mis-recorded as PASS). The first
    verdict mentioned wins. If none is found the result is "UNKNOWN", never a
    silent PASS.
    """
    plain = re.sub(r"[*_`#>]", "", text or "")
    m = _VERDICT_RE.search(plain)
    return m.group(1).upper() if m else "UNKNOWN"


def build_critic_subagent(
    db_tools: dict[str, Any], semantic_text: str = ""
) -> dict[str, Any]:
    """Build the critic SubAgent config."""
    prompt = CRITIC_BASE_PROMPT
    if semantic_text:
        prompt += (
            "\n\n## One-Shot SQL Mode (Semantic Layer Active)\n"
            "Attached table schemas and semantic rules are provided; avoid exploratory `SELECT *` "
            "queries and verify directly against the attached definitions.\n"
            "\n## Active Semantic Layer (Audit Against These Rules)\n"
            f"```yaml\n{semantic_text.strip()}\n```"
        )
    return {
        "name": "critic",
        "description": (
            "Audits SQL queries and results for silent wrong answers: join fan-out, "
            "grain mismatches, active semantic-layer violations, nulls, or 0-row results."
        ),
        "system_prompt": prompt,
        "tools": [
            db_tools["run_sql"],
            db_tools["describe_schema"],
            db_tools["profile_column"],
        ],
        "middleware": [
            SubagentSchemaMiddleware(),
            ToolCallLimitMiddleware(run_limit=CRITIC_MAX_TOOL_CALLS, exit_behavior="continue"),
        ],
    }
