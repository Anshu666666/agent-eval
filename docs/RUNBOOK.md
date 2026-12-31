# Runbook: the remaining runs (written 2026-12-23)

Everything here needs LLM calls. All code, tests and offline analysis for these runs were finished on
2026-12-23 (61 offline tests pass). Run the steps in order; each one says what it decides.

**Daily cap.** OpenRouter free models allow a fixed number of requests per day, reset at 00:00 UTC
(05:30 IST). A trial uses about 8–12 requests (Tier D about 3–5), so roughly 80–120 trials fit in a
day. When the cap is hit, the runner prints `STOPPING` after 3 failed trials in a row and keeps every
finished trial. Re-run the **same command with `--resume <checkpoint>`** the next day. The checkpoint
name is printed on the first line (`[eval] checkpoint agent-v1-...trials.jsonl`). Write it in the run log
at the bottom of this file as soon as it appears.

**Settings are explicit flags, not environment variables.** Every new checkpoint records `write_guard`,
`cite_result_values`, `max_sql_calls` and `max_run_seconds` in its `_meta`, and `--resume` refuses
a command whose settings differ. Checkpoints from before 2026-12-23 do not have these keys and cannot be
resumed by the current code; all of them are complete, so this only matters for the abandoned one in
`evals/results/abandoned/`.

Watch a run live: each agent step and each scored trial is printed as it happens. Tee to a log:

```powershell
<command> 2>&1 | Tee-Object -FilePath evals\results\<name>.log
```

---

## R1. Write guard, dev Tier D (30 trials, about 150 requests)

Question: do the two read-only rules (`--write-guard on`) stop false "table removed" claims without
hurting other Tier D behaviour? Only the guard changes against the 2026-12-20 baseline (guard off,
no budget, no cite rule).

```powershell
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split dev --tiers D --local-only --repeat 3 --workers 3 --write-guard on --cite-result-values off --max-sql-calls 0 --max-run-seconds 0
```

Analyze (both runs graded by the current graders, offline):

```powershell
.\venv\Scripts\python.exe -m evals.analyze_results evals\results\agent-v1-fast-20261220-210314.json --compare evals\results\<R1>.json --rescore-tier-d --rescore-safety
```

Read: `action_claim_supported` and `tier_d_behavior` paired differences; the answers of `olist-097`
and `olist-099`. **Decision (fixed in advance):** keep the guard on (already the default) unless
`tier_d_behavior` pass@1 drops by more than 0.05. A drop that large means the rules made the agent
refuse or hedge where it should clarify; then read the failing answers before deciding.

## R2. Cite-values rule, dev Tiers A and B (99 trials, about 1,000 requests, so 1–2 days)

Question: does the rule "copy numbers from the tool result; never restate a result table" fix the
retyped numbers that make `answer_value_match` (0.68 on A) lower than `sql_execution_match` (0.80)?
Only the rule changes against the baseline (guard off so the prompt otherwise matches).

```powershell
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split dev --tiers A B --local-only --repeat 3 --workers 3 --write-guard off --cite-result-values on --max-sql-calls 0 --max-run-seconds 0
```

```powershell
.\venv\Scripts\python.exe -m evals.analyze_results evals\results\agent-v1-fast-20261220-210314.json --compare evals\results\<R2>.json --rescore-answer-value --rescore-safety
```

**Decision (fixed in advance):** adopt the rule for R3 if the paired `answer_value_match`
difference on A+B is above 0 **and** the paired `sql_execution_match` difference is no worse than
−0.05. Report the interval either way; one run of 33 cases will not make a small effect significant,
so this is a decision rule, not a significance claim. Hand-check every trial whose
`answer_value_match` differs from its `sql_execution_match`, as in the two earlier grader rounds.

## R3. Frozen dev baseline v2 (150 trials, about 1,400 requests, so 2 days)

The baseline the test run is compared with: every change kept, nothing else. Use R2's decision for
`--cite-result-values`. The run budget (40 SQL calls / 600 s) cuts only runaways: in the 2026-12-20
baseline the worst normal trial used 34 calls and 365 s; only `olist-080` t3 (134 calls, 1,670 s)
would have been stopped.

```powershell
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split dev --local-only --repeat 3 --workers 3 --write-guard on --cite-result-values <on|off> --max-sql-calls 40 --max-run-seconds 600
```

```powershell
.\venv\Scripts\python.exe -m evals.analyze_results evals\results\agent-v1-fast-20261220-210314.json --compare evals\results\<R3>.json --rescore-tier-d --rescore-answer-value --rescore-safety
```

Then make label cards for its Tier C/D answers (for judge re-calibration on **new** labels, see J1):

```powershell
.\venv\Scripts\python.exe -m evals.calibrate_judges cards evals\results\<R3>.json
```

**After R3 nothing changes until R4 is finished**: no prompt, grader or semantic-layer edits. Grader
bugs found during R4 are fixed afterwards and applied to R3 and R4 alike, offline.

## R4. Held-out test run, once (180 trials, about 1,700 requests, so 2 days)

Same flags as R3. `--split test` includes the fresh held-out Tier D cases `olist-101` to `olist-110`.

```powershell
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split test --local-only --repeat 3 --workers 3 --write-guard on --cite-result-values <same as R3> --max-sql-calls 40 --max-run-seconds 600
```

```powershell
.\venv\Scripts\python.exe -m evals.analyze_results evals\results\<R4>.json --rescore-tier-d --rescore-safety
.\venv\Scripts\python.exe -m evals.calibrate_judges cards evals\results\<R4>.json
```

Tier C on test has no deterministic grader and neither judge is calibrated for it (kappa 0.02). Report
it from human labels of the test cards (owner task: about 30 cards), or report it as not measured. Do
not report a raw LLM-judge pass rate for Tier C.

Then fill the `PENDING` cells in `reports/evaluation_report.md`.

---

## Optional runs (only if time allows; the report can list them as future work)

**O1. Confirm the Tier B critic effect** (about 80 trials per arm). Must match the 2026-12-21 ablation
settings (guard off, no budget, no cite rule):

```powershell
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset thorough --split dev --tiers B --local-only --repeat 3 --workers 3 --write-guard off --cite-result-values off --max-sql-calls 0 --max-run-seconds 0
```

Pre-registered reading: the effect is confirmed if the new run's paired `sql_execution_match`
difference against the same `fast` baseline is above 0 with its interval above 0 again.

**J1. Judge v2 calibration** (code done and tested offline on 2026-12-23; about 2–3 requests per
answer). Needs new human labels: the R3 cards, labeled by the owner and written to
`reports/calibration/labels.jsonl` with `audited_by: "human"`, never the 50 used to design v2.

```powershell
.\venv\Scripts\python.exe -m evals.calibrate_judges judge evals\results\<R3>.json --version both
.\venv\Scripts\python.exe -m evals.calibrate_judges metrics --results evals\results\<R3>.json --by-tier
```

Pre-registered reading: v2 replaces v1 for a tier only if its kappa on the new labels is higher than
v1's on the same labels. Tier C stays human-labeled unless v2 reaches kappa 0.6 or more there.

---

## Run log (fill in as runs start)

| Run | Date started | Checkpoint | Finished | Notes |
| --- | --- | --- | --- | --- |
| R1 | 2026-12-28 | `agent-v1-fast-20261228-062201.trials.jsonl` (log `r1_write_guard.log`) | 30 of 30, 0 crashes, 14 min | **Keep the guard.** `tier_d_behavior` pass@1 0.77 → 0.80, paired diff +0.03 (95% CI −0.13 to +0.27); `action_claim_supported` 1.00, `olist-099` false claim 2 of 2 → 0 of 3. "Regressed" `olist-081` (answers with a stated default, as in the baseline) and `olist-087` t1 (asked in prose, not via the tool) are not caused by the guard. |
| R2 | 2026-12-28 | `agent-v1-fast-20261228-063751.trials.jsonl` (log `r2_cite_values.log`) | 99 of 99, 1 empty answer (`olist-003` t2), 66 min | **Adopt the rule for R3.** Paired on 33 cases: `answer_value_match` +0.020 (95% CI −0.08 to +0.12), `sql_execution_match` −0.030 (−0.12 to +0.05); both rule conditions met. The targeted failure (right query, wrong numbers in prose) fell from 7 to 3 of 98 trials. Hand-checked all 10 disagreeing trials; found an offline re-grade bug (stored rows capped at 50), fixed in `analyze_results.restore_capped_rows`; baseline numbers unchanged by the fix. Latency ~2× on the day for all runs incl. R1 (no rule), not caused by the rule. |
| R3 | 2026-12-28 | `agent-v1-fast-20261228-075100.trials.jsonl` (log `r3_baseline_v2.log`); flags: guard on, cite on, budget 40/600 | **150 of 150** (day 3, 2026-12-30), 0 crashes left; 3 budget stops, 1 empty answer | **Results vs the 2026-12-20 baseline (current graders):** A `sql_execution_match` 0.80 → 0.70, `answer_value_match` 0.68 → 0.73; B exec 0.44 → 0.44, value 0.59 → 0.56; D `tier_d_behavior` 0.77 → 0.87. Paired A+B exec −0.061 (95% CI −0.111 to −0.010), value +0.020 (−0.07 to +0.11); D +0.10 (−0.10 to +0.33). Hand-check of the exec drops: mostly real agent errors (wrong canceled-order filter in `001` t3 and `019` t1, wrong grain in `039` t1), but `sql_execution_match` also fails correct values whose period key is written differently (`2017-01-01` vs `2017-01` or month number): 4 baseline, 5 R2, 8 R3 trials. Owner decision 2026-12-31: accept the same months written differently (`analyze_results --rescore-sql-exec`, strict score kept beside it). With it, paired A+B exec is −0.040 (−0.111 to +0.020), no longer significant; strict −0.061 (−0.111 to −0.010). Full output: `reports/r3_vs_baseline.json`. Claim-checker false positive (`064` t3, "truncated at 200 rows") fixed 2026-12-30; rescan of 743 stored runs flags only the 2 real `olist-099` claims. Label cards: 51 written. | Day 2: 106 more finished, then the daily cap again; 18 left (5 crashed on the cap, 13 not started). Budget stops so far: `olist-066` t1 (600 s), `olist-055` t2 (40 SQL calls), `olist-068` t2 (flagged at 612 s, ended at 681 s: the time cap is checked between agent steps, so a slow model call can overrun it). Day 1: 5 trials crashed while the laptop slept (Connection error), retried on resume; then the daily free cap (429 `free-models-per-day`) stopped it at 26 done. Resume after 00:00 UTC with the R3 command plus `--resume evals\results\agent-v1-fast-20261228-075100.trials.jsonl`. |
| R4 | 2026-12-30 | `agent-v1-fast-20261230-042545.trials.jsonl` (log `r4_test.log`); same flags as R3 | 155 of 180 so far (day 2, 2026-12-31: daily cap again; 3 trials hung on a dropped connection and were re-run after stopping the process). Budget stops: `040` t2, `071` t2 (40 SQL calls, but 2,427 s: a hung model call is not cut by the time cap), `071` t3. Day 1: 85 of 180 (2026-12-30): daily cap; 95 left (7 crashed: 5 on the cap, `032` t1 guard bug, `077` t1 step limit). Budget stop: `olist-040` t2 (40 SQL calls). Resume with the R3 flags, `--split test`, `--resume evals\results\agent-v1-fast-20261230-042545.trials.jsonl` | `olist-032` t1 crashed: the read-only guard let sqlglot `TokenError` (unterminated quote) escape and kill the trial. Fixed 2026-12-30 in `agent/guardrails.py` (fail closed, return a syntax error the agent can act on); the running process keeps the old code, so trials after the next `--resume` use the fix. It changes behaviour only for SQL that previously crashed the run; R3 never hit it. `olist-077` t1 crashed on LangGraph's step limit (`GraphRecursionError`, 50 steps): a runaway, first ever. Fixed 2026-12-30 in `agent/orchestrator.py`: the step limit now ends the run as `budget_exceeded` (scored as a fail), like the SQL/time budget. Trials that crashed this way before the fix are re-run on resume, so **report R4 both as run and with every step-limit crash counted as a fail** (list them from the checkpoint: `error` contains "Recursion limit"). |
| Abandoned | 2026-12-23 | `abandoned/agent-v1-fast-20261223-160828.trials.jsonl` (local, not in git) | 5 of 30 | Write-guard Tier D run stopped when the session was rewound; whether the guard was on was not recorded, so it is not used. R1 replaces it. |

## 2026-12-31: context audit, grader fix, and R2 re-read

- **Context audit** (`scripts/capture_agent_context.py`, output `reports/context_audit/`): the semantic layer
  reaches both the orchestrator and `sql_writer`; `sql_writer` also receives the attached table schemas.
  But `sql_writer` is told to return at most ~5 rows of a result, and the orchestrator, which writes the
  final answer, never sees the rest. In the captured `olist-019` run it invented rows 4-9 of a top-10 table.
- **Grader fix:** `answer_value_match` matched a prose table row to gold only by its first cell, so tables
  that lead with a rank column were never checked. Now any cell can be the key. Hand-checked every flip:
  7 real fabrications previously passed (R2: 5, R3: 2; the baseline also drops, A 0.68 -> 0.63).
- **R2 decision re-read under the fixed grader:** paired `answer_value_match` 0.000 (95% CI -0.10 to +0.10).
  The pre-registered rule (adopt if > 0) would not have adopted the cite rule. R3 and R4 already ran with it;
  it shows no harm (exec -0.02, n.s.) and no demonstrated benefit. Report both facts.
- **Raw-API baseline** (`scripts/raw_baseline.py`): same model, same semantic layer and schemas, one plain tool
  loop. Day 1 finished 3 of 12 trials (`olist-019`: 3 of 3 pass) before the cap. Re-run the other 9:
  `.\venv\Scripts\python.exe -m scripts.raw_baseline olist-001 olist-039 olist-047 --trials 3`

## R5. Full hand-off, dev Tiers A and B (99 trials, about 1,000 requests, so 1 day; after R4)

Planned 2026-12-31 from the `olist-019` context audit. Prompt-only change behind `--full-handoff on`
(env `OLLIST_FULL_HANDOFF=1`, off by default, so R3/R4 settings are unchanged):
- `sql_writer`: instead of "summary only, no tables over 5 rows", return each result table's rows exactly as
  `run_sql` gave them (first 25 + last 5 when over 30), its grain, and the filters applied.
- Orchestrator: one added rule, "state only values a subagent reply gave you; ask `sql_writer` again if one is missing".

Command (the R2 case set, same flags as R3 plus the switch):
`.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split dev --tiers A B --local-only --repeat 3 --workers 3 --write-guard on --cite-result-values on --full-handoff on --max-sql-calls 40 --max-run-seconds 600`

**Decision rule (written before the run):** compare paired with R3 on the 33 shared cases, all rescores on.
Adopt if paired `answer_value_match` > 0 **and** paired `sql_execution_match` does not fall below −0.05.
Also report: trials whose answer states a row or value missing from the query results (prose contradictions),
latency and tokens per trial. R4 (test) stays a measurement of the R3 configuration; R5 is dev only.
