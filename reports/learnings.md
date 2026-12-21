# Text-to-SQL Context Engineering Learnings

Practical lessons learned from debugging live traces of the Olist Analytics Agent (`agent-v1`, `nvidia/nemotron-3.5-lightning:free`) against multi-grain tables, non-obvious uniqueness constraints, and custom business metrics.

Every item below came directly from an observed trace failure or evaluator false negative — not guesswork.

---

## 1. Raw column names are never enough — document **table grains** explicitly

Models assume foreign keys like `order_id` or `customer_id` are unique (`1:1`). On real relational schemas they often are not.

What must be stated explicitly in the semantic layer (`semantic_layer/metrics.yaml`):
- **Primary/effective grain of every table**, especially bridge and child tables:
  - `orders`: 1 row per `order_id`.
  - `order_items`: 1 row per `(order_id, order_item_id)` — multiple items per order.
  - `order_reviews`: 1 row per `(review_id, order_id)` — **NOT unique on `order_id`**. In Olist: `99,224` rows, `98,673` unique `order_id`s (551 orders with multiple reviews), and `98,410` unique `review_id`s (814 rows share a `review_id` across multiple orders).
  - `order_payments`: 1 row per `(order_id, payment_sequential)` — multiple payments per order.
  - `customers`: `customer_id` is regenerated per order; unique buyers require `COUNT(DISTINCT customer_unique_id)`.
  - `geolocation`: `1,000,163` lat/lng rows for zip prefixes — must be aggregated before joining.
  - `category_translation`: covers 71 of 73 categories — must be `LEFT JOIN`ed.

**Evidence:** On `olist-039` (`run_3f5dddaed441`), the orchestrator actually profiled `order_reviews.order_id` (`99,224` vs `98,673`) and still let `sql_writer` join `order_reviews` to `order_items` before averaging.

---

## 2. Explicit **pair-wise fan-out warnings** — and why `COUNT(DISTINCT ...)` is a dangerous trap

Whenever two `1:N` child tables share a parent key (`order_items × order_payments`, `order_items × order_reviews`), joining them at the parent grain multiplies rows in both directions.

**Subtle lesson from `olist-039` (`run_3f5dddaed441`):**
- Small/free models frequently try a shortcut: *"I'll use `COUNT(DISTINCT review_id)` to avoid fan-out!"*
- That fixes the **count**, **NOT** the **average**.
- Computing `AVG(orv.review_score)` after joining `order_reviews × order_items` silently weights an order with 5 items **5×** inside the mean.
  - Example: `office_furniture` (many multi-chair orders) dropped from **3.6164** (Gold) to **3.4932** (Agent) — off by **0.1232 stars**.
  - `stationery`: **4.2447** vs **4.1939** (`-0.0508`).
  - `pet_shop`: **4.2381** vs **4.1851** (`-0.0530`).
- Even worse, because `review_id` is shared across multiple `order_id`s in Olist (`98,410` unique `review_id` vs `99,224` rows), `COUNT(DISTINCT review_id)` slightly undercounts vs `COUNT(*)` (`stationery`: `2,294` vs `2,302`; `pet_shop`: `1,700` vs `1,703`; `perfumery`: `3,157` vs `3,165`).

**Takeaway for context design:** State explicitly that `COUNT(DISTINCT ...)` **never** fixes `AVG(...)` or `SUM(...)` after a fan-out join — require pre-aggregation in a CTE at the parent grain (`GROUP BY order_id`) *plus* deduplicating `(order_id, entity)` pairs. Also note whether `AVG(review_score)` should be calculated per order (`rev_by_order` CTE) or per review row, and whether `review_id` is globally unique.

---

## 3. Document **mixed-filter CTE rules** across business metrics

A single user question often mixes two metrics with **different valid row populations**.

- Example (`olist-051`): *"on-time delivery rate"* requires `order_status = 'delivered' AND order_delivered_customer_date IS NOT NULL`, whereas *"revenue"* requires `order_status NOT IN ('canceled', 'unavailable')`.
- Example (`olist-039`): *"average review score"* must **NOT** exclude `canceled` / `unavailable` orders — customers leave valid negative reviews on canceled orders!

Without an explicit rule in both the semantic layer and `sql_writer` prompt, models pick the strictest `WHERE` filter and share it across the entire query, silently corrupting the other metric.

**Fix that worked (`olist-051`):** Add a rule requiring one CTE per metric population, each with its own `WHERE` clause, joined at the final entity grain — plus an explicit note on `average_review_score` stating not to drop canceled/unavailable orders.

---

## 4. Keep **orchestrator delegation declarative** — never let it prescribe SQL recipes

When an orchestrator writes literal `JOIN` paths or `WHERE` clauses into `task(subagent_type="sql_writer", description=...)`, it anchors `sql_writer` onto flawed shortcuts before `sql_writer` even reads the attached schemas.

Observed in traces:
- `olist-039` (`run_3f5dddaed441`): orchestrator wrote *"Join order_reviews to orders to order_items to products to category_translation"* — `sql_writer` copied that flat join verbatim.
- `olist-051` (`run_a6492a897ace`): orchestrator still prescribed `AVG(CASE WHEN ...)` and `SUM(order_items.price)` AND omitted the brackets around `Tables: sellers, orders, order_items.` — triggering the **all-9-tables schema fallback** in `SchemaAttachmentMiddleware`.

**Takeaway:** Prompt wording alone is fragile on smaller/free models (`[TABLES: ...]` missed in `olist-051` even with `"CRITICAL"`). When an invariant matters structurally (like selective schema attachment), either enforce it with **structured tool parameters** (e.g. an explicit `tables: list[str]` field) or validate/retry — and always surface fallback events clearly in the UI.

---

## 5. Deduplicate system prompt context

Before the prompt fix, `semantic_layer/metrics.yaml` was injected **twice** into the orchestrator system prompt (once inside `_build_orchestrator_prompt` and once by `SemanticContextMiddleware`). Duplicate rules waste context tokens and distract attention without adding signal. Inject each artifact from a single source of truth.

---

## 6. Knowing a metric's formula ≠ knowing the question is unambiguous

For clarification / Tier D benchmarks (`olist-081`: *"Show me the revenue"*), models hesitate to call `ask_clarification` when `metrics.yaml` already defines `revenue`. They assume *"I know how to compute revenue, so I shouldn't ask."*

**Fix that worked (`olist-081`):** `run_174c67a9537d` (`0.0`, 49.5s, 2 SQL calls) → `run_aa6160d15f7d` (`1.0`, **3.91s**, 0 SQL calls) immediately after adding an explicit `clarification_policy` clarifying that missing timeframe, grouping, ranking metric, or comparison target still requires `ask_clarification` even when the formula is known.

---

## 7. Explain tool side effects to prevent hallucinated follow-up queries

Both `olist-017` (`run_f03154947589` Query #2) and `olist-051` (`run_a6492a897ace` Query #2) showed the same harmless quirk: after running a valid query with `table_name="top_sellers_revenue_reviews"`, the free model immediately ran `SELECT * FROM top_sellers_revenue_reviews` and hit `Catalog Error: Table does not exist`.

Small models treat a `table_name` parameter as if it materialized a DB table/view. Even with a warning in `SQL_WRITER_BASE_PROMPT`, it still happens occasionally — a great candidate for a lightweight guardrail note or tool description tweak (rename/clarify `table_name` -> `csv_label` if desired).

---

## 8. Always show **real** injected context in your eval UI — never mock snippets

Early `FileTreeTerminal` rendered hardcoded mock snippets (`olist_relations.sql`, a 5-line `metrics.yaml`, and `agent/*.py` pseudocode). That creates a dangerous illusion while debugging: reviewers think the agent "saw" `olist_relations.sql` when the file didn't even exist on disk.

**Rule:** An eval trace viewer should only display what the backend actually injected (`semantic_layer/metrics.yaml` when `enable_semantic_layer=true`, the exact `attached_schemas` + `selective` vs `fallback_all` badge, `run_events.jsonl`, and `run.log`). Note also that `GET /api/runs/{run_id}/context` currently reads `metrics.yaml` live from disk rather than a per-run snapshot — snapshotting `metrics_sha256` or full YAML in `traces/` is the next hardening step for historical reproducibility.

---

## 9. Separate **agent bugs** from **harness false negatives** before tuning prompts

Every `0.0` score is NOT an agent failure. From the audited 5-case dev re-run and Day 1 taxonomy:

| Case | Score | True Root Cause |
|---|---|---|
| `olist-051` (`run_a6492a897ace`) | `sql_execution_match = 0.0` | **Harness false negative:** Agent returned exact matching numbers in 3 cols (`seller_id, on_time_delivery_rate, revenue`); Gold SQL selected an unasked 4th helper col (`delivered_orders`), and `_rows_approx_equal` rejects whenever `g_cols > p_cols`. |
| `olist-017` (`run_f03154947589`) | `semantic_layer_compliance = 0.0` (`exec = 1.0`) | **AST false positive:** `sql_writer` deduplicated `order_items × order_reviews` inside a CTE via `ROW_NUMBER() OVER (PARTITION BY oi.order_id, oi.seller_id ORDER BY r.review_id)` + `WHERE rn = 1`. Our `sqlglot` check flags any `SELECT` referencing both tables even when deduplicated. *(Caveat: picking 1 arbitrary review per `(order_id, seller_id)` differs conceptually from `AVG(review_score)` per order, even though all 10 rows matched Gold here.)* |
| `olist-039` (`run_3f5dddaed441`) | `exec = 0.0`, `sem = 0.0` | **Real agent bug:** `COUNT(DISTINCT review_id)` deduplicated counts (mostly), NOT `AVG(review_score)` post-join — plus shared `review_id`s across orders caused slight count deltas (`2294` vs `2302`). |
| `olist-058` (earlier gold) | `exec = 0.0` | **Non-deterministic gold SQL:** Had `LIMIT 200` with no `ORDER BY` (fixed by adding `ORDER BY p.product_id`). |
| `olist-018` (earlier gold) | Method mismatch | Cross-verified with independent pandas (`evals/pandas_verify.py`); updated gold SQL to proportional `payment_value / SUM(payment_value)` allocation instead of double-counting multi-payment orders. |
| Tier D (`tier_d_behavior_check`) | Open evaluator bug | Checks `behavior == "abstain"` instead of `refuse` / `explain_range` labels used in `questions.jsonl`. |

**Rule:** Always inspect the trace + side-by-side SQL + rows before editing prompts. When the model actually gets the math right, fix the **evaluator** (or gold SQL), not the agent prompt.
