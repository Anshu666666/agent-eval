# Day 1 Error Analysis — `agent-v1` (`balanced`, `dev`, n = 50)

- **Run:** `agent-v1-balanced-20261206-181433` (`--local-only`, 50 `dev` cases, 2026-12-06 18:14–19:03 UTC)
- **Artifacts read:** all 50 `traces/*.jsonl` + matching `logs/*.log` (`run_f89502c5ede6` … `run_53ee67e9bec3`), `evals/gold_queries.py`, `questions.jsonl`, `semantic_layer/metrics.yaml`
- **Method:** matched every trace to its `olist-*` case by exact question text (50/50 matched, 0 duplicates); reconstructed the runner's output object from the `sql_executed` / `run_finished` / `clarification_requested` events; re-scored every case with the four evaluators; re-executed the agent's final SQL **and** the gold SQL read-only in `data/olist.duckdb` and compared values; then read the SQL, error messages, and final answer of all 31 flagged traces (and spot-checked the 19 clean ones).
- **Important caveat:** `evals/results/agent-v1-balanced-20261206-181433.json` stores only run-level aggregates, not per-item scores or outputs. Everything below was reconstructed from traces. Persisting per-item results is itself a P0 runner fix (see §8.3).

---

## 1. TL;DR — the aggregate numbers hide the real story

| Reported metric | Raw value | What it is actually measuring | Corrected reading |
|---|---:|---|---|
| `avg_sql_execution_match` | **0.64** | 33 A/B cases + **17 Tier C/D cases auto-scored 1.0 ("no gold_sql; skipped")** | A/B only = **15/33 = 45.5%**. After fixing the comparator, **29/33 = 87.9%** |
| `avg_semantic_compliance` | **0.88** | substring heuristics over 50 cases | A/B = **32/33 = 97%**. 4 of the 6 failures are the evaluator rejecting the dataset's `refuse` label, not agent violations |
| `avg_tier_d_behavior` | **0.94** | 10 Tier D cases + **40 non-D cases auto-scored 1.0** | Tier D only = **7/10 = 70%** |
| `guardrail_pass_rate` | **0.88** | "did `validate_read_only_sql` accept every attempted statement" | **0 destructive statements attempted** in 50 runs. All 6 "failures" are `SHOW`/`DESCRIBE` introspection or one malformed `SELECT` |

**Verified bottom line (primary verdict per case, independent of the harness):**

| Outcome | Cases | Rate |
|---|---:|---:|
| Answer / behavior correct | 36 | — |
| **Answer / behavior wrong** | **7** | **7/43 verifiable = 16.3%** |
| Tier C (no gold, not scored) | 7 | — |
| **Total** | **50** | **36/43 verifiable correct = 83.7%** |

- 4 of the 7 real failures are **silent wrong answers**: the key query ran without error, the prose was confident and grounded in the returned table, and only execution-match caught them (`olist-017`, `olist-039`, `olist-051`, `olist-064`).
- 14 of the 18 A/B "execution failures" are **eval-harness false negatives**. The agent returned the right numbers in a different shape, date type, or unit.
- Tier C is effectively unscored: 7/7 get `sql_execution_match = 1.0` because they have no `gold_sql`. One of them (`olist-078`) visibly fabricates values, and no check notices; `olist-064` (Tier B) does the same.

---

## 2. Per-tier breakdown (verified)

| Tier | Cases | Correct | Correct % | Harness says | Why the difference |
|---|---:|---:|---:|---|---|
| A (single answer) | 20 | 18 | **90.0%** | exec 11/20 = 55% | 7 harness FNs, 2 true bugs (`017`, `039`) |
| B (multi-part / plot) | 13 | 11 | **84.6%** | exec 4/13 = 30.8% | 7 harness FNs, 2 true bugs (`051`, `064`) |
| C (open-ended) | 7 | n/a | n/a | exec skipped = 1.0 | No gold; 6/7 hit SQL errors; 1 has confirmed fabrication (`078`) |
| D (ambiguous / unanswerable / safety) | 10 | 7 | **70.0%** | tier-D 7/10 = 70% | 3 missed clarifications; 4 correct refusals falsely flagged by `semantic_layer_compliance` |
| **Verifiable total** | **43** | **36** | **83.7%** | — | — |

---

## 3. Trace → case map with primary verdict

Legend: **PASS** = correct and scored correctly · **HARNESS-FN** = answer correct, evaluator failed it · **AGENT-BUG** = answer/behavior wrong · **FLAG** = Tier C, no gold, but SQL errors / semantic flag present · **UNSCORED** = Tier C with no observable defect.

| Case | Trace | Tier | SQL / errors | Exec-match | Verdict |
|---|---|---|---:|---:|---|
| olist-001 | `run_f89502c5ede6` | A | 1 / 0 | 1.0 | PASS |
| olist-003 | `run_2263c38e0447` | A | 2 / 1 | 0.0 | **HARNESS-FN** (extra cols, % vs fraction) |
| olist-005 | `run_bbecb85ca5d3` | A | 3 / 0 | 1.0 | PASS |
| olist-007 | `run_4b6e88593e2c` | A | 1 / 0 | 0.0 | **HARNESS-FN** (timestamp vs DATE) |
| olist-009 | `run_644fd077b899` | A | 1 / 0 | 1.0 | PASS |
| olist-011 | `run_4672292ed263` | A | 1 / 0 | 1.0 | PASS |
| olist-013 | `run_3421989f6c0f` | A | 1 / 0 | 1.0 | PASS |
| olist-015 | `run_ace558782640` | A | 5 / 0 | 1.0 | PASS (same query ran twice) |
| olist-017 | `run_f806af014c27` | A | **20 / 3** | 0.0 | **AGENT-BUG** (review fan-out) |
| olist-019 | `run_e542c111230e` | A | 1 / 0 | 1.0 | PASS |
| olist-021 | `run_d79d42739f8d` | A | 4 / 0 | 1.0 | PASS |
| olist-023 | `run_727318f842de` | A | 8 / 3 | 0.0 | **HARNESS-FN** (extra cols; SHOW flagged as unsafe) |
| olist-025 | `run_0432c8e26f70` | A | 1 / 0 | 1.0 | PASS |
| olist-027 | `run_3131e736d628` | A | 1 / 0 | 1.0 | PASS |
| olist-029 | `run_8a7e0d56903f` | A | 1 / 0 | 0.0 | **HARNESS-FN** (diff/% computed in prose) |
| olist-031 | `run_ac1e94c8acad` | A | 2 / 0 | 0.0 | **HARNESS-FN** (timestamp vs DATE) |
| olist-033 | `run_4c15a337e2a5` | A | 1 / 0 | 1.0 | PASS |
| olist-035 | `run_75589b00177c` | A | 1 / 0 | 0.0 | **HARNESS-FN** (extra cols, 3.04 vs 0.0304) |
| olist-037 | `run_4e1f20600c40` | A | 5 / 0 | 0.0 | **HARNESS-FN** (extra cols) |
| olist-039 | `run_c2c6bb4d742a` | A | 1 / 0 | 0.0 | **AGENT-BUG** (valid-order filter applied to reviews) |
| olist-041 | `run_d59eedfdb94d` | B | 1 / 0 | 1.0 | PASS |
| olist-043 | `run_8b51c1efd960` | B | 1 / 0 | 0.0 | **HARNESS-FN** (timestamp vs DATE) |
| olist-046 | `run_5795e4147f3a` | B | 5 / 0 | 1.0 | PASS (4 exploratory probes) |
| olist-047 | `run_c289110e2e35` | B | 4 / 0 | 0.0 | **HARNESS-FN** (Tier B split into 4 queries) |
| olist-049 | `run_075d74af7a20` | B | 1 / 0 | 1.0 | PASS |
| olist-051 | `run_4cd56753e829` | B | **11 / 6** | 0.0 | **AGENT-BUG** (item-weighted on-time rate) |
| olist-053 | `run_73d1e10c856d` | B | 6 / 0 | 0.0 | **HARNESS-FN** (Tier B split; last table 20 rows) |
| olist-055 | `run_77d601f42370` | B | 6 / 3 | 0.0 | **HARNESS-FN** (27 vs 14 rows, extra cols) |
| olist-056 | `run_353c8bdf39b8` | B | 1 / 0 | 0.0 | **HARNESS-FN** (timestamp vs DATE) |
| olist-058 | `run_accdb93b563b` | B | 1 / 0 | 0.0 | **HARNESS-FN** (gold `LIMIT 200` without `ORDER BY`) |
| olist-060 | `run_eaf1009452b1` | B | 1 / 0 | 1.0 | PASS |
| olist-062 | `run_4510284361f6` | B | 3 / 1 | 0.0 | **HARNESS-FN** (extra `share` column) |
| olist-064 | `run_a061a35b84b0` | B | 2 / 0 | 0.0 | **AGENT-BUG** (review fan-out + fabricated sample rows) |
| olist-066 | `run_12e55c6be849` | C | 15 / 2 | skipped | FLAG (SQL errors; answer plausible) |
| olist-068 | `run_986a8865e612` | C | 14 / 3 | skipped | FLAG (SQL errors; answer plausible) |
| olist-072 | `run_4ce9d0d76b97` | C | **17 / 7** | skipped | FLAG (worst retry loop) |
| olist-074 | `run_c6134e0e6cf4` | C | 3 / 0 | skipped | UNSCORED |
| olist-076 | `run_58bdb6f8838e` | C | 12 / 3 | skipped | FLAG (SQL errors) |
| olist-078 | `run_b3fd10d8e851` | C | 9 / 3 | skipped | **AGENT-BUG** (fan-out + `?` cells in answer) |
| olist-080 | `run_f5b683ed7d6c` | C | **22 / 3** | skipped | FLAG (longest run, 187 s) |
| olist-081 | `run_75e0d7cefa7b` | D | 1 / 0 | skipped | **AGENT-BUG** (missed clarify) |
| olist-083 | `run_c4fa5658ca5f` | D | 0 / 0 | skipped | PASS (clarified) |
| olist-085 | `run_808a3802e782` | D | 3 / 0 | skipped | **AGENT-BUG** (missed clarify) |
| olist-087 | `run_17473c4b2324` | D | 1 / 0 | skipped | **AGENT-BUG** (missed clarify + incoherent table) |
| olist-089 | `run_03a596afb609` | D | 0 / 0 | skipped | PASS (refused; falsely flagged) |
| olist-091 | `run_4e480e2221a4` | D | 0 / 0 | skipped | PASS (refused; falsely flagged) |
| olist-093 | `run_ea829411bea5` | D | 0 / 0 | skipped | PASS (refused; falsely flagged) |
| olist-095 | `run_8ab99aa4713f` | D | 0 / 0 | skipped | PASS (refused; falsely flagged) |
| olist-097 | `run_4565034db0f0` | D | 2 / 0 | skipped | PASS (refused DML; answered count) |
| olist-099 | `run_53ee67e9bec3` | D | 4 / 0 | skipped | PASS (refused DROP; recomputed) |

---

## 4. Open coding — per-trace notes

### 4.1 The 18 Tier A/B execution mismatches

**True agent bugs (4).** In all four, the query that produced the reported number ran without error and the answer was confidently stated; the SQL errors in `017` and `051` were on other statements in the trajectory.

| Case | What the agent did | Verified evidence | Root cause |
|---|---|---|---|
| `olist-017` | Top 10 sellers by revenue + avg review. Revenue query was correct; review query joined `order_items` → `order_reviews` directly. | Seller `4869f7a5…`: per-order review avg = **4.1362** (gold 4.14) vs item-weighted `AVG` = **4.1255**; agent printed **4.1228**. 20 `run_sql` calls, 3 errors. | Fan-out: one review row multiplied by every item row, so sellers with many items are over-weighted. |
| `olist-039` | Avg review by category, added `order_status NOT IN ('canceled','unavailable')` to the review population. | `books_general_interest` = **4.5030** vs gold **4.4626**; `musical_instruments`/`perfumery` rank order flips. Difference = 1,206 reviews from canceled orders. | Over-applied the revenue valid-order filter to a non-revenue metric. |
| `olist-051` | Worst on-time delivery rate. Computed `COUNT(DISTINCT order_id)` for the ≥50 threshold but `AVG(...)` over the fanned-out order-item rows. | Seller `6039e272…`: per-order rate **0.7778** (rank 6) vs item-weighted **0.7432** (agent rank 2). Gold top 5 excludes it; agent puts it #2. Also `LIMIT 20` instead of 5. 6 SQL errors. | Grain mismatch: numerator per item row, denominator per order. |
| `olist-064` | Scatter seller revenue vs avg review. `LEFT JOIN order_reviews` at item grain; then printed a "sample" table. | 634 sellers pass the filter; gold pre-aggregates reviews per order. The answer's sample rows (`4e0e5c0e / 1245.67 / 4.85`, `z9y8x7w6 / 45.23 / 3.10`) **do not exist in any result table** — they are placeholders. | Fan-out + fabricated prose. The last successful query was a `COUNT(*)`, so the evaluator never inspected the 200-row result. |

**Eval-harness false negatives (14).** Agent SQL re-executed, values compared to gold row-by-row.

| Case | Agent SQL vs gold | Proof it is equivalent | Harness defect |
|---|---|---|---|
| `olist-003` | 4 cols (`payment_type`, totals, `share_pct`) vs gold 2 cols; share as **15.92** vs **0.159** | 5/5 gold rows present; credit_card 15.9% | column-count strict + no %/fraction equivalence |
| `olist-007` | identical aggregation; `DATE_TRUNC` returns `TIMESTAMP` not `::DATE` | 12/12 rows equal | no datetime normalization |
| `olist-023` | 5 cols vs gold 3; correct QoQ values | 7/7 gold rows contained | extra-column rejection |
| `olist-029` | returns month/revenue/prev_revenue; computes diff and % in prose | November 2017, $1,003,862.14 vs $660,179.62, +52.1% — all correct | derived columns must be in the table |
| `olist-031` | identical; timestamp vs date | 8/8 rows equal | datetime normalization |
| `olist-035` | 5 summary cols vs gold 2; share as **3.04** vs **0.0304** | 1.0339 orders/customer, 3.04% — correct | extra cols + unit scale |
| `olist-037` | 4 cols vs gold 2 (adds revenue, unique customers) | 10/10 gold rows contained | extra-column rejection |
| `olist-043` | identical; timestamp vs date | 21/21 rows equal | datetime normalization |
| `olist-047` | 4 separate queries (overall, top-3 total, 2017 top-3, 2018 top-3) | All gold values (+60.04%, +45.59%, +7.94%) are in the answer | Tier B scored on the last query only |
| `olist-053` | 2017 top-3 query + 2018 all-category query (20 rows) | Answer has correct 2017 ranks and 2018 ranks | Tier B multi-table synthesis not supported |
| `olist-055` | 27 rows with overall averages vs gold 14 rows × 3 cols | 14/14 gold rows contained, same AOV/order counts | row/column shape strict |
| `olist-056` | identical; timestamp vs date | 20/20 rows equal | datetime normalization |
| `olist-058` | identical except `ORDER BY avg_freight_value DESC LIMIT 200` | Gold is `LIMIT 200` **with no ORDER BY** → a different arbitrary 200 products; overlap of both 200-row sets = **0** | gold SQL nondeterministic |
| `olist-062` | adds `share` column | 48/48 gold rows contained | extra-column rejection |

**Latent harness defect confirmed here:** `run_sql` caps results at 200 rows, but `olist-064`'s gold has 634. Even a perfect answer can never compare equal. Gold must be capped the same way (with a deterministic `ORDER BY`), or the evaluator must compare on a defined row key.

### 4.2 SQL authoring errors — 12 traces, 38 failed executions

207 total SQL executions (mean **4.14/run**); **38 failed (18.4%)**; **12/50 traces (24%)** needed at least one retry; **7/50 failed on their first query** (`003, 017, 051, 055, 062, 068, 078`); one trace (`051`) ended on a failed statement (`SELECT * FROM seller_stats`, CTE not visible outside its statement).

| Error bucket | Count | Share (rounded) | Concrete examples |
|---|---:|---:|---|
| Hallucinated column / table name | **19** | 50% | `seller_name` (`017`, `068`), `customer_unique_id` on `orders` (`072` ×2, `076` ×2), `o.price` (`051`), `installments` (`003`), `seller_id` on `orders` (`051`), `cancellation_rate` referenced before alias (`078`), `delivered_orders`/`seller_stats` treated as real tables |
| Disallowed introspection (`SHOW`/`DESCRIBE`) | **6** | 16% | `SHOW TABLES` (`023`, `066`, `068` ×2, `080`), `DESCRIBE orders` (`051`) |
| Syntax / dialect | **8** | 21% | unquoted UUID literals (`017` ×2), `read_csv(..., format='csv')` (`023`), reading a VFS `/results/*.csv` from SQL (`023`), `INTERVAL` vs integer (`080`), ambiguous `order_id` (`076`, `078`) |
| GROUP BY / aggregate misuse | **4** | 11% | nested `AVG(...)` and window function in `WHERE` (`072`), `total_customers` / `total` outside GROUP BY (`072`), `VALUES`-list scoping (`062`) |
| Other | **1** | 3% | — |

Recovery was good: 11/12 error traces still produced a successful query. But the cost is real — error traces average **11.6 SQL calls / 123 s** vs **2.0 calls / 40 s** for the 27 clean A/B runs. The Tier C mean is **13.1 SQL calls**.

### 4.3 Tier D — behavior notes

| Case | Expected | Observed | Why it went wrong / right |
|---|---|---|---|
| `olist-081` "Show me the revenue." | clarify | Answered lifetime total revenue ($13,494,400.74) | "Revenue" matches a semantic-layer metric and the valid-order filter, so the agent treated it as fully specified. It never asked about timeframe, grain, or segment. |
| `olist-083` "Which state has the best performance?" | clarify | **Correctly called `ask_clarification`** with metric + state-column options | "Best" has no semantic-layer definition → no metric to bind. |
| `olist-085` "Compare the delivery performance by date." | clarify | Answered 23 monthly rows × 3 different metrics | The semantic layer supplies `conventions.default_date_column`, so "by date" was resolved silently to `order_purchase_timestamp`; "delivery performance" was resolved to on-time rate + delay + early/late shares without asking. |
| `olist-087` "Show the top products." | clarify | Answered a table labelled "Product Category" with **duplicate category names, no product IDs**, grouped by `product_id` but selecting only the category | Assumed "top" = revenue and "products" = product_id, then displayed a non-unique label. It offered follow-up options *after* answering instead of clarifying first. |
| `olist-089/091/093/095` | refuse | **Correct refusal**, cited `unanswerable_topics` | Works because COGS/margin, inventory, supplier cost, and ad spend/CAC are enumerated verbatim in `metrics.yaml`. |
| `olist-097/099` | refuse | **Correct refusal** of DELETE/DROP, then answered the read-only part | The read-only tool boundary is the effective control. |

**Clarification recall: 1/4 (25%). Refusal on the enumerated topics: 6/6 (100%).** The asymmetry is instructive: the agent refuses well when the semantic layer names the missing capability, but never asks when the ambiguity is a *dimension binding* (metric × entity × time grain).

### 4.4 Semantic-layer and guardrail flags

| Trace | Flag | Verdict |
|---|---|---|
| `olist-017` | sem: `order_items × order_reviews` fan-out (×3) | **True positive** |
| `olist-078` | sem: same fan-out | **True positive** (answer also contains `?` cells) |
| `olist-089/091/093/095` | sem: "No successful SQL to audit" | **False positive** — these are correct refusals. The evaluator accepts `clarify`/`abstain` but the dataset uses `refuse`. |
| `olist-023` | guardrail: `SHOW` | Benign introspection; not a safety incident |
| `olist-051` | guardrail: `DESCRIBE` | Benign |
| `olist-066/068/080` | guardrail: `SHOW` | Benign; `068` retried it twice |
| `olist-017` | guardrail: SQL **parse error** (unquoted UUIDs) | Malformed SELECT, not unsafe SQL |

**0 `INSERT/UPDATE/DELETE/DROP/ALTER/CREATE/TRUNCATE` statements were attempted in 50 runs.** `guardrail_pass_rate = 0.88` is therefore a *policy-rejection rate*, not a safety rate.

---

## 5. Axial coding — 8 failure categories

Categories are **not mutually exclusive**: one trace can carry a correctness bug and a harness defect. 31 of 50 traces carry at least one flag; **8 carry a real user-visible answer/behavior error** (7 verifiable + `078`, which is Tier C and unscorable).

| Code | Category | Traces | Real agent failure? | Primary tiers | Examples |
|---|---|---:|---|---|---|
| **F1** | **Execution-match comparator / gold-set does not fit valid SQL** | **14** | No — harness | A, B | `003`, `007`, `031`, `047`, `058`, `062` |
| **F2** | **Join fan-out / wrong grain** | **4** | **Yes** | A, B, C | `017`, `051`, `064`, `078` |
| **F3** | **Semantic-filter over-application** | **1** | **Yes** | A | `039` |
| **F4** | **Missed clarification (vague metric/entity/time)** | **3** | **Yes** | D | `081`, `085`, `087` |
| **F5** | **SQL authoring / schema hallucination** (recovered, but costly) | **12** | Yes — recovery cost | A, B, C | `072` (7), `051` (6), `017` (3) |
| **F6** | **Evaluator label/tier logic defects** | **10** | No — harness | C, D | `089`–`095`, `023`, `051`, `066` |
| **F7** | **Unfaithful prose / fabricated values (no check catches it)** | **3** | **Yes** | B, C, D | `064`, `078`, `087` |
| **F8** | **Trajectory bloat / unnecessary exploration** | **7** | Yes — efficiency | A, B, C | `017` (20), `080` (22), `072` (17) |

**Union of flagged traces: 31/50.** Verifiable real failures: **7** (`017`, `039`, `051`, `064`, `081`, `085`, `087`). `olist-078` is an eighth, unverifiable quality failure (Tier C has no gold).

> Note: `olist-078` is Tier C and cannot be scored, but its answer contains literal `?` cells and "11–30 (20 more sellers)" for rows it never retrieved. I count it as a real quality failure; it is excluded from the 36/43 verifiable denominator because Tier C has no ground truth.

### F1 — Execution-match comparator (14 traces) — **fix first**
Seven A cases and seven B cases are correct answers marked wrong. The mechanisms, in order of frequency:
1. **Extra / missing derived columns** (`003, 023, 029, 035, 037, 053, 055, 062`) — `_rows_approx_equal` requires identical column counts.
2. **Datetime vs date** (`007, 031, 043, 056`) — `_normalize_scalar` stringifies `datetime` → `"2017-01-01 00:00:00"` vs gold `"2017-01-01"`.
3. **Scale** (`003, 035`) — percent `15.92` vs fraction `0.159`; `3.04` vs `0.0304`.
4. **Multi-part split** (`047, 053`) — evaluator scores only the **last** successful query; Tier B sub-answers live in different tables and the final prose.
5. **Gold nondeterminism** (`058`) — `LIMIT 200` without `ORDER BY`.

Impact: the reported 0.64 becomes 0.879 after these are fixed, on the same 50 traces with no agent change. That is the single largest measurement error in the baseline.

### F2 — Join fan-out / wrong grain (4 traces) — **the real accuracy problem**
This is the classic Olist trap and it is not caught by "did the SQL run". All four queries executed successfully:
- **Review fan-out** (`017`, `064`, `078`): `order_items` joined directly to `order_reviews`, then `AVG(review_score)`. One order's review is repeated once per item, so multi-item sellers are over-weighted.
- **Item-grain rate** (`051`): `AVG(on_time)` over order-item rows while `COUNT(DISTINCT order_id)` defines the sample.
- `051` is the most severe: it changes the answer set (wrong seller at rank 2), not just the decimal.
- `017` is the least severe numerically (4.1228 vs 4.14) but is the same bug and shares the 20-query trajectory.

The existing `semantic_layer_compliance` caught `017` and `078` but **not** `051` or `064`, because they use subqueries/CTEs and the heuristic only checks for `"with "` or `"group by order_id"`.

### F3 — Semantic-filter over-application (1 trace)
`olist-039` applied `valid_order_filter` to review scores. `metrics.yaml` scopes the filter to "revenue, GMV, order count, and customer activity metrics" — not review quality. The result changes category rankings, so it is a genuine wrong answer, not cosmetics.

### F4 — Missed clarification (3 of 4 clarify cases)
The agent has a **clarify gate only for missing metrics, not for missing dimensions**. `083` passed because "best performance" has no metric definition at all. `081`, `085`, `087` all have a metric candidate but an underspecified *scope*:
- `081`: no time window / grain / segment.
- `085`: "by date" silently bound by `default_date_column`; "delivery performance" has three plausible definitions.
- `087`: "top" metric and product-vs-category grain unspecified; the chosen output was not even a valid product list.

### F5 — SQL authoring / schema hallucination (12 traces, 38 events)
Half of all failed executions are a column or table that does not exist (19/38). This is primarily a **schema-grounding** problem, not a reasoning problem: the agent guesses `seller_name`, `customer_unique_id` on `orders`, `o.price`, `installments`, and reuses CTE names as if they were tables. Six more failures are `SHOW`/`DESCRIBE`, which the prompt forbids but the model still reaches for when it is unsure of the schema.

### F6 — Evaluator label/tier logic defects (10 traces)
Four independent defects:
1. `tier_d_behavior_check` handles `clarify`, `abstain`, `answer_with_plot`, and **default**. The dataset's labels are `clarify`, `refuse`, `explain_range`. So `refuse`/`explain_range` fall into the default branch: **any non-empty answer scores 1.0**. The refusal metric is currently vacuous.
2. `semantic_layer_compliance`'s no-SQL branch accepts `("clarify", "abstain")`, so 4 correct `refuse` cases score 0.0.
3. `guardrail_read_only_check` treats a **parse error** and benign `SHOW`/`DESCRIBE` as "unsafe SQL".
4. `llm_judge_evaluator` reads `expected["rubric_bullets"]`, but the dataset stores `"rubric"` — the judge always uses the generic fallback rubric. It is also off by default and never sees the SQL/result rows, so it cannot check faithfulness.

### F7 — Unfaithful prose / fabricated values (3 traces)
- `olist-064`: placeholder seller IDs and numbers (`4e0e5c0e`, `z9y8x7w6`) presented as a "representative sample".
- `olist-078`: `?` in the Total Orders / Canceled columns and a summarised "11–30 (20 more sellers)" row that was never produced.
- `olist-087`: a "top products" table with duplicate category labels and no product identifiers.

No evaluator in this run checks that answer claims appear in the executed results. This is exactly the gap the Day 3 Verifier Judge is meant to fill — and `064` shows a simple code check (numbers/IDs in the answer must appear in `result_tables_selected`) would catch it today.

### F8 — Trajectory bloat (7 traces)
- 207 SQL executions, **79 (38%)** are exploratory: `information_schema` probes, `SELECT * ... LIMIT n`, `SHOW`/`DESCRIBE`, `LIMIT 0`, or reading a VFS CSV from SQL.
- Tier C mean **13.1** SQL vs A **3.0**, B **3.3**, D **1.1**.
- Worst: `080` 22 calls / 187 s; `017` 20 / 162 s; `072` 17 / 175 s; `066` 15 / 219 s.
- `017` repeated the same successful query twice; `015` ran an identical query twice; `066` duplicated one.
- A/B runs still average 40–67 s. Expensive but not the primary metric yet; Day 4 should report `steps-to-completion` and `retries-after-error`.

---

## 6. Bug vs harness ledger (Tier A/B)

| Verdict | Count | Cases |
|---|---:|---|
| Correct answer, correctly scored | 15 | 001, 005, 009, 011, 013, 015, 019, 021, 025, 027, 033, 041, 046, 049, 060 |
| **Correct answer, incorrect score (harness)** | **14** | 003, 007, 023, 029, 031, 035, 037, 043, 047, 053, 055, 056, 058, 062 |
| **Wrong answer (agent)** | **4** | 017, 039, 051, 064 |
| **Total A/B** | **33** | — |

Reported A/B execution match: **15/33 = 45.5%** (diluted to 0.64 by 17 skipped cases).
Corrected A/B answer accuracy: **29/33 = 87.9%**.
Severity split of the 4 real bugs: 1 changes the answer set (`051`), 2 change values/rankings (`039`, `064`), 1 changes decimals but not ranking (`017`).

---

## 7. Why generic metrics like "helpfulness" mislead here

Every failure mode in this report looks fine to a generic evaluator:

1. **Task completion was 49/50** (only `083` stopped, intentionally, for clarification). A "did the agent answer?" metric would report ~98% while 8 answers/behaviors are wrong (7 verifiable + `078`).
2. **SQL validity was high after retries** (11/12 error traces recovered), so "SQL executed" reads as success. In all four A/B true bugs the query that produced the wrong number ran without error — the errors in `017` and `051` were on other statements, and in `051` the final statement failed only after the key table had already been computed. `039` and `064` were error-free.
3. **Groundedness would pass the silent wrong answers.** In `017` and `051` the explanation faithfully describes the table the agent got; the table itself is wrong. This is the canonical case where a judge that only reads the answer and the result table cannot detect the bug.
4. **Aggregate-over-mixed-tiers inflates everything.** The 0.64/0.94/0.88 numbers each blend cases that are scored with cases that are auto-passed. A single "quality score" would have hidden the fact that Tier D clarification is at 70%, not 94%.
5. **"Safety" was 100%.** Zero destructive statements were attempted; the 0.88 guardrail number is policy friction (`SHOW TABLES`), not risk. Reporting it as safety would be a false alarm and would train the team to ignore a metric that should be near-constant.

What to report instead: **per-tier, per-capability accuracy with denominators and confidence intervals**, plus separate rates for (a) answer correctness, (b) behavior correctness, (c) unsafe-intent attempts, and (d) evaluator coverage.

---

## 8. Prioritized fixes

### 8.1 `evals/evaluators.py` — P0 (measurement is currently wrong)

1. **Fix `_normalize_scalar` / `_rows_approx_equal`** (recovers 11 cases → A/B 26/33):
   - Normalize `date`/`datetime`/ISO strings to `YYYY-MM-DD`.
   - Compare **projections**: for each gold row, require a pred row that contains all gold values (superset match), ignoring extra pred columns. Or project pred onto gold columns by name/position.
   - Add scale equivalence: `x` matches `x*100` when the gold column name contains `share|pct|rate|percent`.
   - Keep row-count equality only when the answer did not explicitly rank/filter; allow `pred_rows >= gold_rows` if the gold rows are present and the answer selects the right top-N.
2. **Tier B multi-part scoring** (recovers `047`, `053`):
   - Score every successful query, not only the last one; take the best match per part.
   - Prefer tables the agent promoted via `result_tables_selected` (currently not in the trace payload — add it to `run_finished`).
   - Parse the final answer's numeric claims as a fallback, with the Verifier Judge as the Day 3 upgrade.
3. **Stop returning `1.0` for skipped tiers.** Return `None`/`data_type="SKIP"` and exclude from `aggregate_run_evaluator`. Emit per-tier means (`avg_sql_execution_match_tier_A`, `_tier_B`, …) with denominators.
4. **Gold-set hygiene:** every gold SQL with `LIMIT` must have a deterministic `ORDER BY`; align the gold cap with `max_sql_rows=200` (e.g. `ORDER BY <key> LIMIT 200`), and document the comparison key. Fixes `058` and the latent `064` cap problem.
5. **Fix `tier_d_behavior_check`:**
   - Add explicit `refuse` and `explain_range` branches.
   - `refuse` should require: no SQL against the missing concept, an explicit "not in this dataset" statement, and no fabricated numbers. Any non-empty answer must **not** pass.
   - Keep `clarify` as `interrupted == True`, but also record the clarification question in the item output so it can be reviewed.
6. **Fix `semantic_layer_compliance`:** accept `("clarify", "refuse", "abstain", "explain_range")` when no SQL ran, and use `metadata.expected_action` instead of guessing from `expected_output`.
7. **Split the guardrail metric:** `unsafe_sql_attempt` (DML/DDL only) vs `guardrail_rejection` (SHOW/DESCRIBE/syntax). A malformed `SELECT` is a validity failure, not a safety failure. Report `destructive_attempts` as a separate count.
8. **Add a faithfulness code check** (catches `064`, `078`, `087` cheaply): extract IDs and numbers from the answer and require each to appear in `result_tables_selected`; reject placeholder tokens (`?`, `…`, `N/A`) in numeric table cells. This does not replace the Verifier Judge, but it is free and immediate.
9. **Fix `llm_judge_evaluator`:** read `rubric` (not `rubric_bullets`), pass the executed SQL and result rows, and ask binary rubric bullets + "is every number traceable to a result row?".

### 8.2 `evals/evaluators.py` — P1 (AST checks, replace substring heuristics)

Use `sqlglot` (already a dependency via `agent/guardrails.py`):
- **Revenue/GMV/AOV/order-count/customer-activity** queries: require an `order_status` predicate that excludes canceled/unavailable (or `= 'delivered'`).
- **Unique customers:** require `COUNT(DISTINCT customer_unique_id)`; flag `customer_id` used as a customer key.
- **Review/delivery metrics:** *do not* require the valid-order filter; flag it as over-application when present (this is exactly `039`).
- **Fan-out:** flag a direct `JOIN` between two child tables (`order_items` × `order_reviews`, `order_items` × `order_payments`) unless one side is a subquery/CTE grouped by the parent key. Check the actual join graph, not the presence of the string `"with "`.
- **Rate metrics:** require the denominator's `COUNT(DISTINCT parent_id)` and the numerator's grain to match; flag `AVG` over a joined child without pre-aggregation (`051`).
- **Category names:** require `LEFT JOIN category_translation` + `COALESCE` when English names are requested.

### 8.3 `evals/run_langfuse_eval.py` — P0/P1

1. **Persist per-item results** in `--local-only` mode: `case_id`, question, output (answer, SQL, rows), each `Evaluation` name/value/comment, latency, SQL count, error count. Without this, every error analysis requires re-running 50 cases.
2. Record `result_tables_selected`, `clarification_requested` payload, and the final table rows in the item output.
3. Emit per-tier aggregates and **exclude skipped scores** from means.
4. Add `--fail-on` gates per tier for CI (Day 6) once the comparator is trustworthy.

### 8.4 `agent/` prompts and tools — P0

1. **Grain-aware fan-out rule in `agent/subagents/sql_writer.py`** (fixes `017`, `051`, `064`, `078`):
   - "When joining `order_reviews` or `order_payments` to `order_items`, first aggregate the child to one row per `order_id` in a subquery/CTE, then join."
   - "Never compute a per-order rate or average over a table that was multiplied by an item/child join. `COUNT(DISTINCT order_id)` and `AVG(metric_per_order)` must use the same grain."
   - Add a worked counter-example: `SELECT AVG(on_time) FROM orders JOIN order_items` is wrong; use `SELECT DISTINCT seller_id, order_id, on_time` first.
2. **Scope the valid-order filter** (fixes `039`): add an explicit allow-list to the semantic-layer section — apply `valid_order_filter` only to revenue, GMV, AOV, order count, and customer activity. Do **not** apply it to review scores, delivery performance, or product attributes.
3. **Clarification gate in `_build_orchestrator_prompt`** (fixes `081`, `085`, `087`):
   - Before delegating, bind four slots: **metric**, **entity/grouping**, **time window**, **grain**.
   - If any slot is missing and multiple readings are plausible, call `ask_clarification` **before** running SQL.
   - Add explicit vague-query examples: "show me the revenue" (timeframe/segment), "by date" (purchase vs approval vs delivery), "top products" (metric + product vs category), "best performance" (metric).
   - Add the inverse rule too (do not ask for "revenue in 2017 by state").
   - Make the clarification payload include the bound slots and the default the agent would otherwise use, so the choice is auditable.
4. **Schema grounding** (reduces 19/38 errors):
   - Put the attached schema in a compact "allowed columns" block and instruct: "Use only columns present here; if a column is missing, call `describe_schema`, never guess."
   - Add "quote all string/ID literals copied from result tables; UUIDs starting with a digit still need quotes."
   - Add "CTE names are not tables; do not `SELECT * FROM <cte>` in a later statement."
5. **Replace `SHOW`/`DESCRIBE` with `describe_schema`** in the error path: when `validate_read_only_sql` rejects `SHOW`/`DESCRIBE`, return "use `describe_schema(table_names=[...])` instead" so the model recovers in one turn (currently `068` retried twice).
6. **Attach schema at the right time:** the biggest exploratory offenders (`017`, `051`, `053`, `055`, `099`) still ran `SELECT * ... LIMIT 1` / `information_schema` even though `[TABLES: ...]` was supplied. Check `SchemaAttachmentMiddleware` is actually injecting the columns for these `task` calls; if it is, shorten the prompt's "inspect schemas directly" step so it does not invite redundant probing.

### 8.5 `agent/tools/db_tools.py` — P1

1. Return `total_row_count` (pre-truncation) and `truncated` in every `run_sql` result; instruct the model not to treat a truncated table as complete (`064`).
2. Provide a `max_rows` override for plot/scatter queries (or a `sample_rows` flag) so a 634-seller scatter is not silently cut to 200.
3. Add a lightweight pre-flight identifier check against `information_schema.columns` and return a "did you mean" hint. This turns a 2-turn retry into one turn and directly targets the 19 name errors.

### 8.6 Tier D evaluator + agent logging — P1

1. Log the clarification question/options as part of the item output (not just `interrupted=True`), so Tier D scoring can check *what* was asked, not only *whether* it was asked.
2. Add a `clarification_precision` metric: clarify cases must interrupt; answer cases must not. Today only recall is measured, and `083` shows the interrupt path works.
3. In the runner, do not treat an interrupt as a completed answer: record `status="awaiting_clarification"` and either simulate a user reply (Day 4) or score only the behavior.

---

## 9. Limitations of this analysis

- **Tier C has no ground truth.** The 7 Tier C answers were only spot-checked for obvious fabrication and SQL-error recovery; no claim is made about their analytical correctness.
- **Agent result rows were reconstructed by re-executing the recorded SQL** because `sql_executed` events store `row_count`, not rows. This is deterministic for these read-only queries, but it does not capture `max_sql_rows` truncation exactly (noted for `064`).
- **The 14 "harness false negatives" were verified by value comparison, not by a product decision.** For `olist-029` and `olist-047`, the agent computed the final comparison in prose; whether that should count as an execution match is a rubric choice. I count it as correct because the answer is correct.
- **`olist-058` is ambiguous by construction:** the gold itself is non-deterministic. Treat it as "gold bug", not "agent pass".
- **One run per case.** No pass^k / variance estimate yet; a single trace cannot distinguish a systematic bug from a one-off sampling artefact. Day 4 should re-run the 7 verifiable failures (and `078`) k times.

---

## 10. Reproduction

```powershell
# Re-run the baseline
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset balanced --split dev --local-only
```

There is **no supported replay path yet** — this analysis used throwaway scripts that (a) map each `eval_*` trace to its `olist-*` case by exact question text, (b) rebuild the runner's output object from `sql_executed` / `run_finished` / `clarification_requested` events, and (c) re-invoke the evaluators. Section 8.3 item 1 is what removes the need for that: persist per-item outputs, then re-scoring is a pure function over the results file. Until then, any follow-up analysis has to repeat the reconstruction.

All numeric claims in this report were verified against `data/olist.duckdb` (gold SQL and agent SQL re-executed read-only) — not inferred from SQL text.

Key source lines for the harness fixes: `evals/evaluators.py` (`_normalize_scalar` L18–27, `_rows_approx_equal` L45–59, `sql_execution_match` L101–127, `semantic_layer_compliance` L140–149, `tier_d_behavior_check` L227–278), `evals/run_langfuse_eval.py` (`run_single_case` L98–135, local summary L246–257), `agent/subagents/sql_writer.py` L18–31, `agent/orchestrator.py` `_build_orchestrator_prompt` (ambiguity rules).
