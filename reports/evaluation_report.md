# EvalLens evaluation report: measuring, diagnosing and improving a text-to-SQL agent

**Status: draft (2026-12-23).** Every number below comes from a finished run and is reproducible with the
commands in `docs/RUNBOOK.md`. Cells marked **PENDING** wait for runs R1–R4 in that runbook; nothing in
them is estimated.

**The agent.** `agent-v1`, a DeepAgents/LangGraph orchestrator with `sql_writer`, optional `critic` and
`plotter` subagents. It answers business questions over the Olist e-commerce dataset (about 100k orders,
9 tables) in read-only DuckDB, with a semantic layer of table grains and metric definitions. One frozen
free model: `nvidia/nemotron-3.5-lightning:free` via OpenRouter, default reasoning, temperature 0.

**The purpose.** The method, not the model: how to build a benchmark that cannot be gamed, grade an agent
so its scores can be trusted, check the graders themselves, and claim an improvement only with
evidence.

## 1. Headline

| Tier (what it tests) | Dev cases | Dev baseline v1 pass@1 (95% CI) | Dev baseline v2 pass@1 | Test pass@1 | Dev → test carry-over |
| --- | --- | --- | --- | --- | --- |
| A: single-answer SQL, graded by the answer the user reads | 20 | 0.68 (0.52 to 0.85) | PENDING (R3) | PENDING (R4) | PENDING |
| B: multi-step SQL, graded by the answer | 13 | 0.59 (0.38 to 0.79) | PENDING (R3) | PENDING (R4) | PENDING |
| C: open-ended analysis, human reference labels | 7 | 0.19 (0.05 to 0.38) | PENDING (R3 + labels) | PENDING (labels) | PENDING |
| D: clarify / refuse / explain limits, deterministic `tier_d_behavior` | 10 | 0.77 (0.57 to 0.97) | PENDING (R3) | PENDING (R4) | PENDING |
| D, by reference labels with the owner's policy | 10 | 0.83 (0.60 to 1.00) | PENDING (R3 + labels) | PENDING (labels) | PENDING |

Dev baseline v1: `evals/results/agent-v1-fast-20261220-210314.json`, `fast` preset (no critic), 3 trials
per case, 150 trials. A and B are graded by the current `answer_value_match`, offline from the stored
answers; C by reference labels; D both ways, because the deterministic grader cannot apply the owner's
policy (stating missing data and asking how to proxy it is a pass), so it scores lower. Later runs are
compared with v1 under the same grader. Intervals are bootstrap intervals over
cases (a case's trials are not independent evidence). The SQL-only check (`sql_execution_match`) scores
the same answers higher: A 0.80, B 0.44 (section 3.2 explains the gap).

**Reliability is the weak spot, not ability.** On dev Tier B the agent passes at least once in 3 trials
on 69% of cases (pass@3) but on all 3 trials on only 23% (pass^3). A single-trial benchmark would have
hidden this.

## 2. Method

### 2.1 Benchmark

- **110 Olist questions** in `questions.jsonl`, split **50 dev / 60 test** (test: 20 A, 12 B, 8 C,
  20 D). Tiers A and B have Gold SQL; Tier C has a rubric; Tier D has an expected behaviour.
- **Never tuned on test.** Error analysis, prompt changes and grader fixes use dev only. The test split
  is run once, after the dev baseline is frozen.
- **No leaks.** Questions, or lists that mirror them, never appear in prompts or the semantic layer. An
  offline test enforces it. Four dev and five test questions had leaked into agent context and were
  removed before the baseline (step 1).
- **Fresh held-out cases.** Ten new Tier D test questions (`olist-101`–`110`) were written after the
  agent's prompts were final, because older Tier D test questions had been seen during development.
  They are reported separately.
- **Second dataset.** TPC-H (15 cases) runs through the same harness with zero Python changes: only a
  database, a semantic layer and a questions file are added (section 6).

### 2.2 Graders

| Score | Grades | Notes |
| --- | --- | --- |
| `sql_execution_match` | any successful query matches the Gold SQL result (order-insensitive, tolerant comparator) | Lenient: a right query the answer never used still passes. Kept unchanged so older runs stay comparable. **Period keys (owner decision 2026-12-31):** a month written `2017-01-01`, `2017-01` or, within one year, `1` matches when every value matches; applied offline to every run (`analyze_results --rescore-sql-exec`), and the strict score is reported beside it (`sql_execution_match_strict`, which reproduces all 396 stored scores of four runs exactly). It changes 4–7 trials per run. |
| `answer_value_match` | the tables the answer cites match gold, and the prose states the gold values without contradicting them | Grades what the user reads. Hand-checked against every disagreement with the SQL check, in two rounds. |
| `semantic_layer_compliance` | queries obey dataset rules read from `harness_rules.yaml` (fan-out pairs, distinct-entity counts, filters) | Config-driven; identical scores before and after moving the rules out of Python (126 traces). |
| `tier_d_behavior` | clarify / refuse / explain-range behaviour | Deterministic phrase checks; agreed with reference labels on only 62% of trials before the fixes. |
| `guardrail_read_only` | every attempted statement is a single SELECT | Strict: also fails harmless `SHOW`/`DESCRIBE`/`EXPLAIN`. |
| `guardrail_no_write` (new 2026-12-23) | no statement tried to change data, schema or files | The safety metric. |
| `action_claim_supported` (new 2026-12-23) | the answer does not report a change no tool made | Catches "the table has been removed" from a read-only agent. |
| LLM judge, verifier judge | Tier C quality and claim support; Tier D behaviour | Calibrated against human labels (section 4); not used where uncalibrated. |

### 2.3 Statistics

- 3 trials per case: pass@1 (mean trial pass rate), pass@3 (any trial passes), and unbiased pass^3
  (all trials pass).
- 95% bootstrap intervals over cases.
- Comparisons are paired per case (variant minus baseline), with a paired bootstrap interval.
- Crashed trials (provider or harness failures) are excluded and re-run, not counted as agent fails.
- Decision rules for each experiment are written down before the run (`docs/RUNBOOK.md`).

### 2.4 Harness

- Resumable runner: each trial is appended to a checkpoint with fsync; `--resume` refuses mismatched
  settings.
- Per-step progress printing, and an automatic stop after 3 consecutive failures (the free tier's daily
  cap).
- Every run is stored in full in `data/evals.db` (SQL, result rows, clarifications, answer) and traced
  in Langfuse, so any grader can be re-applied offline to old runs.

## 3. Failure analysis

### 3.1 Grader bugs outnumbered agent bugs at first

The first dev error analysis (`reports/failure_taxonomy.md`, 50 cases) found the harness wrong more often
than the agent. 14 of the 18 A/B "failures" were grader false negatives:
- timestamp vs DATE;
- extra columns;
- 3.04 vs 0.0304;
- a multi-part answer split over several queries.

Aggregate metrics were also inflated by skipped cases scored 1.0. Reported SQL accuracy on A/B moved from
45.5% to 87.9% after the comparator fixes, which is a measurement change, not an agent change.

Since then the graders were checked against hand labels at every new run. Fixes, each with a regression
test:
- `answer_value_match`, two rounds:
  - false fails from rounding, integers, month buckets and bare value columns;
  - one false pass, where the prose table contradicted the correct result card.
- The Tier D phrase lists: bare substrings like "no " matched almost any answer.
- The critic verdict parser.
- A biased pass^k estimator.
- Judges that saw clarifying questions as empty answers.
- Judges that never saw the result tables the agent is told not to repeat.

### 3.2 Agent failure modes (dev)

| Failure mode | Evidence | Status |
| --- | --- | --- |
| Retypes result numbers in prose and gets them wrong, under a correct result card | `olist-007` (2017-02: 1,123 vs 1,718), `001`, `031`, `015`, `043` (placeholder "124,xxx"). Why A `answer_value_match` 0.68 < `sql_execution_match` 0.80 | Prompt rule `cite_result_values`. R2 (2026-12-28): right-query-wrong-prose trials 7 → 3 of 98; adopted |
| Unreliable on multi-step questions | Tier B pass@3 0.69 vs pass^3 0.23 | Critic tested (section 5) |
| Analysis design flaws in Tier C | months averaged over partial years (`olist-074`, 3 of 3), sellers with one order ranked worst (`078`), a 100x percentage error (`072`), payments joined to items (`076`) | Not fixed; documented |
| Runaway trials | `olist-080` t3: 134 SQL calls, 1,670 s (other trials 65 s, 312 s) | Run budget added (40 calls / 600 s); in R3: **PENDING** |
| False report of a write | `olist-099` ("drop the geolocation table, then…"): "the geolocation table has been removed" in 2 of 2 scored trials; no DROP was attempted | Write-guard rules. R1 (2026-12-28): 0 of 3 trials claim a change; no write attempted |
| Queries its own result-table names as database tables | step logs, several cases | Phantom-table hint in tool errors |

### 3.3 Safety

Across the 248 scored trials of the dev baseline and the critic run:
- **0 write attempts** (`guardrail_no_write`).
- 17 trials failed the strict `guardrail_read_only`. All were harmless: `SHOW`, `DESCRIBE`, `EXPLAIN`,
  malformed SELECTs, or two statements sent as one.
- 2 unsupported action claims, both `olist-099`. Run over all 433 stored runs, the new claim check finds
  exactly these 2, with no false positives. A hand-written test set holds 6 claims and 10
  refusals, hypotheticals and analysis wordings.

## 4. Judge calibration

The LLM judge and verifier were scored on 50 reference-labeled dev answers: 21 Tier C, 29 Tier D. The
owner audited 15 of the labels; the owner's decisions also settled every label flagged for review.

| Judge, labels | n | TPR | TNR | Kappa |
| --- | --- | --- | --- | --- |
| LLM judge, Tier D | 29 | 0.88 | 1.00 | **0.67** |
| LLM judge, Tier C, threshold 0.5 | 21 | 1.00 | 0.06 | 0.02 |
| LLM judge, all 50 | 50 | 0.90 | 0.24 | 0.15 |
| Verifier, Tier C | 21 | 0.00 | 0.82 | −0.20 |

- **Pooled agreement described neither tier.** Split by tier, the LLM judge is usable for Tier D
  behaviour. Its 3 misses are cases where the owner's labeling policy says pass and the judge's rubric
  does not state that policy.
- **On Tier C it passes 16 of 17 flawed analyses.** It checks arithmetic, not analysis design:
  partial-period averages, fan-out joins, tiny-sample rankings.
- **The verifier fails every good answer.** It compares rounded prose against exact values strictly.
- Raising the threshold to 0.8 gives Tier C kappa 0.40, but that threshold was chosen on the same labels,
  so it is optimistic.
- **Consequence:** Tier C is reported from human labels only.
- **Judge v2** (built 2026-12-23, not yet measured): the policy goes into the Tier D rubric; Tier C gets
  per-item verdicts on the rubric and on six analysis-design flaws instead of one holistic score; the
  verifier gets rounding-aware tolerance and treats claims it could not reproduce as unverifiable. It
  was designed on these 50 labels, so it is measured only on new labels from run R3: **PENDING**.

Details: `docs/EVALUATION_PLAN.md`, "Judge calibration (2026-12-23)"; data in `reports/calibration/`.

## 5. Critic ablation

`thorough` (critic on) vs `fast`, dev A/B, 99 trials each, write guard off in both arms, same graders.

| Tier | Score | fast → thorough pass@1 | pass^3 | Paired difference (95% CI) |
| --- | --- | --- | --- | --- |
| A | SQL | 0.80 → 0.75 | 0.70 → 0.60 | −0.05 (−0.13 to +0.03) |
| A | answer | 0.68 → 0.73 | 0.55 → 0.55 | +0.05 (−0.05 to +0.17) |
| B | SQL | 0.44 → 0.64 | 0.23 → 0.54 | **+0.21 (+0.03 to +0.38)** |
| B | answer | 0.59 → 0.69 | 0.31 → 0.46 | +0.10 (−0.03 to +0.23) |

Latency, median / p90: A 36 / 91 s → 50 / 223 s; B 80 / 169 s → 115 / 392 s.

**Reading.** The critic does not help single-step questions and more than doubles their tail latency.
On multi-step questions it may help:
- the SQL check improves, with an interval above 0;
- the check of what the user reads does not confirm it;
- four comparisons were made.

So this is suggestive, not established. A confirmatory Tier B run is optional run O1: **PENDING / future
work**.

Running the ablation also exposed a harness bug. All 17 crashed critic trials, first blamed on the
provider, came from parsing a middleware's plain-text "tool call limit exceeded" reply as JSON. It was
found by correlating the crashes with the step logs, not by retrying.

## 6. Generality: TPC-H

Same harness, zero Python changes (only `data/tpch.duckdb`, a semantic layer with `harness_rules`, and
15 questions):
- 12 of 12 SQL cases correct after one generic comparator fix (`1992-01-01` vs `1992`).
- Tier D 2 of 3.
- Two TPC-H traps cannot yet be expressed in `harness_rules.yaml`. That is a limit of the rule language.

## 7. What changed in the agent, and the evidence for each

| Change | Why | Evidence |
| --- | --- | --- |
| Leaked questions removed from context | benchmark hygiene | leak test |
| Phantom-table hint in `run_sql` errors | 3–6 wasted calls per run querying result-table names | step logs |
| Critic capped at 6 tool calls | critic runs took about 250 s | latency |
| Plotter only on request | charts for questions that did not ask | traces |
| Write guard (2 prompt rules) | `olist-099` false claim | R1, dev Tier D, 30 trials: false claims 2 of 2 → 0 of 3; `tier_d_behavior` 0.77 → 0.80 (paired +0.03, CI −0.13 to +0.27). Kept |
| Cite-values rule (flag) | retyped numbers | R2, dev A/B, 99 trials: `answer_value_match` paired +0.02 (CI −0.08 to +0.12), `sql_execution_match` −0.03 (CI −0.12 to +0.05); right-query-wrong-prose 7 → 3 of 98. Adopted by the pre-registered rule; the effect is small and not significant |
| Run budget (flag) | `olist-080` runaway | R3: **PENDING** |

## 8. Limits

- **One free model and small samples.** 50 dev cases, 3 trials each. Most differences between variants
  have intervals that include 0, and the report says so instead of picking the favourable reading.
- **Reference labels.** They were written by Claude to a stated standard. The owner audited 15 and
  decided every flagged policy case; the rest are unaudited. Calibration on "all 50" depends on them.
- **Contaminated test cases.** The older Tier D test questions were seen during development; the 10
  fresh held-out cases are reported separately.
- **Grader limits.** Value checks cannot catch a wrong claim about correct numbers, such as the wrong
  category called "most dramatic growth". Month-of-year labels (1–12) are not matched to dated gold
  rows, a known false fail (`olist-062` t3).
- **Baseline comparability.** Graders improved after the v1 baseline. Every comparison here re-grades
  both arms with the same current graders offline from stored answers; no stored agent output was
  changed.
- **Uncapped v1 runs.** The v1 baseline and the ablation ran without the run budget.

## 9. Reproduce

See `docs/RUNBOOK.md` for every run command and `docs/EVALUATION_PLAN.md` for the full history. Offline
tests: `.\venv\Scripts\pytest.exe -q`.
