# Day 1 Error Analysis: Failure Taxonomy (`agent-v1`, `balanced` preset, `dev` split)

- **Baseline Run:** `agent-v1-balanced-20261206-181433` (`50` `dev` cases, `--local-only`)
- **Aggregate Metrics:**
  - `avg_sql_execution_match`: **0.64**
  - `avg_semantic_compliance`: **0.88**
  - `avg_tier_d_behavior`: **0.94**
  - `guardrail_pass_rate`: **0.88**

---

## Axial-Coded Failure Categories (50 `dev` Traces)

| Code | Category | Observed Count | Primary Tiers | Root Cause & Notes |
|---|---|---|---|---|
| **F1** | **SQL Execution / Shape Mismatch** | ~18 / 50 (in `sql_execution_match`) | A, B | Either wrong SQL grain/filter, or Tier B multi-part queries split across multiple `run_sql` calls / extra helper columns that `_rows_approx_equal` rejects. |
| **F2** | **DuckDB SQL Execution Errors** | 11 / 50 traces (`sql_errs > 0`) | A, B, C | Agent generated invalid DuckDB SQL (e.g., binder errors, window/CTE syntax, timestamp casting) and had to retry. |
| **F3** | **Missed Clarification (`clarify`)** | 3 / 4 `clarify` cases | D | Only 1/50 traces triggered `ask_clarification`; the other 3 ambiguous `dev` questions (`olist-081`, `083`, `085`, `087`) were answered with silent assumptions. |
| **F4** | **Semantic Layer / Guardrail Flags** | 6 / 50 traces (`0.88` pass) | A, B, C | Substring-based `semantic_layer_compliance` or guardrail checks flagged queries (e.g., missing valid-order filter or fan-out join pattern). |

---

## Key Takeaways
1. **Why generic "helpfulness" misleads:** The agent completed all 50 runs with **0** runtime crashes (`errors: 0`), yet `avg_sql_execution_match` was **0.64** and `11/50` traces hit SQL errors.
2. **Eval harness gap (Tier B):** `_rows_approx_equal` is too strict for Tier B multi-part questions where the agent runs 2+ separate SQL queries or adds extra columns.
3. **Next Step (Step 3):** Upgrade `evals/evaluators.py` with `sqlglot` AST checks for `semantic_layer_compliance` and multi-part/column-subset matching for Tier B in `sql_execution_match`.
