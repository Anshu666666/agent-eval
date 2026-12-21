# 05 — Verified Status, Findings & Remaining Roadmap

## Verified Baseline State
- **Tests:** `tests/test_smoke.py` (9), `tests/test_langfuse_integration.py` (6), `tests/test_eval_live_stream.py` (4), `tests/test_eval_store_and_reconnect.py` (3).
- **Frontend:** `cd playground; npm run build` passes cleanly across all 13 routes.
- **Langfuse v5:** 100 cases synced to dataset `olist-agent-eval-v1` (keep intact).

## Day 1 Error Analysis (`reports/failure_taxonomy.md`, 50 `dev` cases)
- Initial `avg_sql_execution_match` reported `0.64` (`15/33` A/B + `17` C/D auto-scored `1.0`).
- Manual trace audit revealed **14/18 A/B failures were harness false negatives** (extra columns, `TIMESTAMP` vs `DATE`, percent vs fraction, Tier B split queries, non-deterministic `olist-058`). All addressed in `evals/evaluators.py` & `evals/gold_queries.py`.
- True accuracy: **36/43 (83.7%)** verifiable cases correct; **4 silent wrong-answer bugs** where SQL ran cleanly:
  - `olist-017`: review fan-out on seller revenue
  - `olist-039`: valid-order filter wrongly applied to reviews
  - `olist-051`: on-time rate averaged at item grain (changes top-5)
  - `olist-064`: review fan-out + fabricated sample rows
- Tier D: refusals **6/6**, clarification recall **1/4** (`081`, `085`, `087` answered instead of asking).
- SQL authoring: 38/207 executions failed (18.4%); 11/12 affected traces self-recovered.
- 2-model pandas cross-verification (`evals/pandas_verify.py`): caught double-counting in `olist-018` (fixed via proportional payment-share allocation).

## Recent Fixes Completed
- Fixed `AttributeError: 'list' object has no attribute 'name'` in `api/main.py` (`trajectory_efficiency` returns `list[Evaluation]`).
- Added `data/evals.db` (`evals/store.py`) shared by both UI and CLI, enriched `/api/evals/cases`, and added run history / delete / clear endpoints.
- Made **both** `/api/chat/stream` and `/api/evals/run/stream` run in daemon threads with `_RUN_HUB` SSE replay+live tail so refreshes never interrupt runs.
- Refactored `/evals` into full-width `Benchmark Cases` and `Live Evaluation` tabs with URL state persistence and mid-run reattach.

## 2026-12-21 Methodology Reset (plan doc: https://claude.ai/artifact/Weg4rFL5awS2Lun1xkPS7S)
- **Truncation guard:** `max_tokens` 4096 -> 16384; empty subagent output / `finish_reason=length` / empty final answer emit `run_warning`; eval runs with an empty answer persist as `status=error` (`EMPTY_ANSWER`).
- **Reasoning experiment:** `--reasoning off` is 6x faster per call but failed `olist-039` 3/3 (flat-join brief + phantom-table loops). Keep provider-default reasoning.
- **Leak removal:** benchmark questions removed from the orchestrator ambiguity rule and `metrics.yaml` (`clarification_policy` rewritten as ambiguity types; `unanswerable_topics` deleted). Leak test added. Earlier Tier D numbers (incl. the `olist-081` fix) are not trustworthy.
- **Grader fixes:** critic verdict parser (`**FAIL**` was recorded PASS; unparseable now `UNKNOWN`); Tier D `refuse`/`explain_range` keyword checks tightened (old ones passed nearly any answer); unbiased pass^k.
- **Plumbing (before baseline):** phantom-table hint in `run_sql` errors; critic capped at 6 tool calls (`ToolCallLimitMiddleware`); plotter only when a chart is requested.
- **Generality:** evaluator rules moved to `harness_rules.yaml`; verifier judge gets real schema + semantic layer; `--dataset` convention; TPC-H benchmark added.

## Remaining Work (once OpenRouter rate limit clears)
1. **Fix the 4 agent bugs + Tier D clarification recall** (`017`, `039`, `051`, `064`, `081`, `085`, `087`) via prompts/tools, then re-verify on `dev`.
2. **Judge Calibration (`reports/judge_calibration.md`):** hand-label 50–100 Tier C/D traces (or Langfuse Annotation Queue) and compute TPR, TNR, Cohen's kappa, Rogan-Gladen correction, and bootstrap CIs on `llm_judge_evaluator` vs `verifier_judge_evaluator`.
3. **Ablations & held-out `test` run:** compare `fast` vs `thorough` (Critic off vs on) on `dev` with bootstrap CIs, then run the held-out `test` split once.
4. **Day 5 Retrieval / `enable_er_map` ablation:** evaluate `recall@k`, `MRR`, `nDCG@k` on TPC-DS schema.
5. **UI polish (optional):** check `tier_d_behavior_check` handling of `refuse`/`explain_range` vs `abstain` (currently `abstain` branch checks keywords; `refuse`/`explain_range` fall through to default non-empty answer check).
