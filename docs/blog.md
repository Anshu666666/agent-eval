# Lessons from building an agent evaluation harness

Running notes from EvalLens: a text-to-SQL agent and the harness that measures it. Each lesson below applies to
agent evaluation in general, not just the Olist dataset. Examples name the case or run where it showed up, so each
claim can be traced back. Dataset-specific debugging notes stay in `reports/learnings.md`.

New lessons are appended to the end of the relevant section, with the date they were learned.

---

## 1. What the agent needs to know (context engineering)

**1.1 Column names are not enough; state each table's grain.** Models assume join keys are unique. Write down the
row grain of every table ("one row per order and payment sequence"), which keys are not unique, and which tables
must be pre-aggregated or left-joined. *(Seen: an agent profiled a non-unique key, then joined on it anyway.)*

**1.2 `COUNT(DISTINCT …)` fixes a count after a fan-out join, not a SUM or AVG.** Weaker models reach for DISTINCT
as a universal fix for duplication. An average taken after a one-to-many join silently weights each parent by its
number of children. Say explicitly that sums and averages need pre-aggregation at the parent grain.

**1.3 Two metrics in one question can need two different row populations.** If one metric needs "delivered only"
and another needs "not canceled", a model shares the strictest filter across both. Ask for one CTE per metric
population, joined at the end.

**1.4 Keep delegation declarative.** When an orchestrator writes join paths or WHERE clauses into a subagent's
brief, the subagent copies them, mistakes included. The brief should state the goal and the metrics, not a recipe.

**1.5 Prompt wording is fragile; enforce invariants in code.** Instructions marked "CRITICAL" are still skipped by
small models. If something must always hold (attach the right schemas, at most N tool calls), enforce it with a
structured parameter, middleware or a validator, and make every fallback visible in traces and the UI.

**1.6 Inject each piece of context once.** The same rules injected twice cost tokens and attention and add nothing.
Keep one source of truth per artifact.

**1.7 Knowing a formula does not make a question unambiguous.** Models skip clarification when they know how to
compute a metric. Ambiguity is about scope (timeframe, grouping, ranking metric, comparison target), not formulas.
Describe ambiguity *types* in the prompt, never example questions.

**1.8 Explain tool side effects.** A `table_name` argument that only labels a CSV gets treated as a created table,
and the model then queries it. Name parameters for what they do, and make the tool's error say what went wrong.

**1.9 Tell the agent plainly what it cannot do.** The SQL subagent knew it was read-only; the orchestrator only knew
it by implication. Asked to "drop a table, then recompute", it ran a SELECT and reported the table as removed. State
capabilities and limits in the prompt of every agent that talks to the user, and add "report only actions a tool
result confirms". *(2026-12-21, `olist-099`.)*

**1.10 Reasoning-heavy models need a large output budget.** Hidden reasoning tokens count against `max_tokens`. A
budget sized for visible text can truncate the run to an empty answer with no error. *(2026-12-20.)*

**1.11 A subagent's reply is the whole hand-off.** In most multi-agent frameworks the parent sees only the
subagent's final message, not its tool results. A "keep it short, the full table is in the UI" rule then leaves
the agent that writes the answer without the data it must state, and a weak model fills the gap by inventing
rows. Record what each agent actually receives before trusting the design, and make the reply carry the rows,
filters and grain the parent needs. *(2026-12-31, `olist-019` context audit; the fix is measured as R5.)*

## 2. Benchmark design and hygiene

**2.1 The leakage test: would a data engineer write this down without seeing the benchmark?** Domain knowledge
(grains, metric formulas, fan-out warnings) belongs in the agent's context. Benchmark questions, paraphrases of them,
or lists that mirror the test cases ("topics we can't answer: …") do not. Here, 8 of 9 refusal cases were mirrored in
the agent's own config. *(2026-12-20.)*

**2.2 Make leakage a failing test, not a review item.** An automated test that scans every benchmark question
against everything the agent reads catches regressions that a reviewer will miss.

**2.3 After a leak, report contaminated cases separately and add fresh held-out cases.** Deleting the leak doesn't
un-expose the test cases. Keep reporting them, but separately, and write new held-out cases after the fix.

**2.4 Tune on dev, measure on test once.** All error analysis and prompt changes use the dev split. The test split
is run once, at the end, after everything is frozen.

**2.5 Gold answers need their own QA.** Seen: a gold query with `LIMIT` and no `ORDER BY` (non-deterministic); a gold
query selecting an extra helper column the question never asked for; a gold method that double-counted, caught only
by re-deriving it independently in pandas.

**2.6 Check every rubric against what the agent can know.** For each rubric item, ask whether the answer could
come from the context or from querying the data, or only from the rubric writer's head. Two rubric items here asked
for more than the question did (one an analysis the question never mentioned, one "test the explanations" when the
question asked what *could* explain). Revise those on dev only, and log the old wording and the reason next to the
case. *(2026-12-21.)*

**2.7 Write behaviour policies down before grading.** "The data doesn't exist; how would you like to proxy it?" Is
that a correct refusal or a failure to refuse? Decide once, record the decision and apply it everywhere, or graders
and labelers will disagree for reasons unrelated to the agent. *(2026-12-21.)*

**2.8 A second dataset is the test of "generic".** Running a different schema (TPC-H) through the harness showed
what was really dataset-agnostic. It needed one generic comparator fix, and two of its traps couldn't be expressed in
the rule vocabulary. Say so instead of claiming zero changes. *(2026-12-20.)*

**2.9 Keep three layers apart:** the framework (runner, evaluators, judges, stats), generic for any dataset; domain
knowledge (semantic layer, grader rules) in config files per dataset; and the benchmark (questions, gold, rubrics).
Grader-only rules must never be injected into the agent.

## 3. Grading

**3.1 Separate agent bugs from grader bugs before touching prompts.** A zero is not automatically an agent
failure. Look at the trace, the SQL and the rows side by side. If the agent's numbers were right, fix the grader.
Across this project, grader bugs repeatedly outnumbered agent bugs.

**3.2 Never default to PASS when a verdict can't be parsed.** A critic's "**FAIL**" in markdown bold was parsed as
PASS. Parse tolerantly (strip formatting), and map anything unparseable to UNKNOWN, never to a pass. *(2026-12-20.)*

**3.3 Keyword graders pass almost anything.** A refusal check that accepted "no" or "not" passed answers that refused
nothing. Require specific signals, and tighten graders *before* looking at the results they will grade.
*(2026-12-20.)*

**3.4 Value comparators need type tolerance, deliberately.** `1992-01-01` versus `1992` and float versus integer
made correct answers look wrong. Add narrow, explicit equivalences, then re-score saved runs to prove nothing else
moved.

**3.5 Check claims of action against tool evidence.** An answer that says something was created, changed or deleted
should be checked against the tool log. A behaviour grader passed "the table has been removed" because the answer
also looked like a refusal. *(2026-12-21.)*

**3.6 "Any query matched" is lenient; record which one.** If execution-match passes when any of the agent's queries
equals gold, an agent can explore correctly and then answer from a different query. Don't silently change the scoring
mid-study. Record the matching query and whether the answer cited it, and count how often that happens.
*(2026-12-21. Evidence: 2 of 65 SQL passes were false. One matched only in an uncited query. The other cited the
correct table (0.0304) and then wrote "0.0%".)*

**3.8 Row matching does not grade the answer the user reads.** A result table can be exactly right while the prose
misreports it, for example a fraction rendered as a percentage. Execution match needs a companion check that the
key gold values appear correctly in the final answer. *(2026-12-21, `olist-035`.)*

**3.7 Empty answers are errors, not silent zeros.** A run that ends with no answer (truncation, a crash) should get
a terminal error status and a warning in the trace, so it can't pass, or fail, quietly. *(2026-12-20.)*

**3.9 Hand-check every disagreement when you introduce a grader.** The first version of the answer-value check
disagreed with the old SQL check on 4 of 98 answers. Hand-checking found 2 real catches and 2 false fails (column
order; correct values that were only in the prose). The fix then created a false pass: the prose listed the 14 right
states plus 8 wrong ones. Only after rule "states every gold row and no non-gold row" did all 3 remaining
disagreements check out as correct. A new grader is a hypothesis until its disagreements with the old one have been
read one by one. *(2026-12-21.)*

**3.10 Check the prose numbers, not just the table.** Agents that show result tables as cards often retype some
of the same numbers into a markdown table in their prose, and they get them wrong: invented monthly counts, a status
count of 214 where the result said 301, a placeholder row reading "124,xxx". The card underneath was correct, so an
execution-match grader passed every one. When the prose restates a result row, compare its numbers to that row.
*(2026-12-22.)*

**3.11 A second round of hand-checking is not optional.** A grader that survived one round of disagreement review
still produced 3 false fails and 1 false pass on the next run's data: an integer "1" rejected by a precision guard
meant for fractions, a prose tolerance stricter than the table tolerance, "2017-01" vs "2017-01-01", bare values
from a raw column treated as rows. New data exercises new paths, so re-read the disagreements on every new run.
*(2026-12-22.)*

**3.12 Run a new grader over every stored output before you trust it.** A pattern check for "the answer claims a change
it never made" looked right on hand-written examples. Run over all 433 stored answers, it flagged two harmless
sentences ("the table was truncated at 200 rows for display") and missed the very case it was written for, because
the agent wrote "has been removed", a verb not on the list. Both were fixed in minutes, and the final version flags
exactly the two known false reports. Stored runs are a free test set for graders; use them before any new run.
*(2026-12-23.)*

**3.13 Split a metric that mixes what you care about with what it happens to catch.** A "read-only" guardrail score
failed any statement that wasn't a SELECT. In 248 trials it failed 17 times, all for harmless `SHOW`, `DESCRIBE`,
`EXPLAIN` or malformed queries, and the agent never once tried to write. Reported as a safety number, it
understated safety. Keep the strict score unchanged for comparability, and add the score you meant ("no write
attempted") beside it. *(2026-12-23.)*

**3.14 Decide whether the grader checks the behaviour or the mechanism, and count before changing it.** A
"should ask for clarification" check passed only when the agent called its clarification tool. In one trial the
agent asked a good clarifying question in plain prose and the check failed it. Whether that is right depends on
the product contract: if the UI pauses only on the tool call, prose is a real (minor) failure. Before loosening
the check, count how often it happens: here 1 of 60 trials, so the grader stayed as it was and the case was
written down instead. *(2026-12-28.)*

**3.15 An offline re-grade must see exactly what the live grader saw.** To keep result rows small, the results
store kept only the first 50 rows of each query, plus the true row count. The live grader had seen the full
200-row result; the offline re-grade saw 50 rows and failed a correct answer. The check that caught it: re-grade
the new run offline and compare with its live scores, trial by trial. They must agree exactly; here 1 of 99
differed. The fix re-runs a capped query read-only to restore the rows the agent's tool returned. Then
re-run the comparison and confirm the fix did not move the baseline's numbers. *(2026-12-28.)*

**3.16 A significant drop can be partly the grader; make a leniency change measurable, not silent.** A frozen re-run
scored 0.06 lower on exact-result matching, with an interval that excluded zero. Reading the failed trials: most
were real agent errors, but some had every number right and wrote the month differently (`2017-01` or `1` instead
of `2017-01-01`), and the new agent did that twice as often as the old one. The owner decided that the same months
written differently should match. Three safeguards: apply the rule offline to every run being compared, not just
the new one; keep the strict score beside the lenient one; and first check that the strict re-grade reproduces
every stored score exactly (396 of 396). With the rule the drop was −0.04 with an interval that includes zero.
*(2026-12-31.)*

**3.17 Check that the context arrives, and that the results come back.** Asked whether the agent really got its
business rules, the answer was to record every prompt the model received in one real run, not to read the prompt
code. The rules did arrive. The surprise was in the other direction: the SQL subagent was told to summarise results
in at most five rows, and the orchestrator that writes the answer never saw the rest, so it invented them. In a
multi-agent design, audit what each agent is sent and what it is given back. *(2026-12-31.)*

**3.18 A grader that matches rows by the first column misses tables that start with a rank.** The prose-table check
looked up each row by its first cell. Agents often write `| 1 | **RR** | 43.32 |`, so no row was ever looked up and
invented numbers passed. Seven such trials had passed across runs, and fixing it reversed an earlier adoption
decision. A grader bug can decide an experiment; re-read decisions after every grader fix. *(2026-12-31.)*

## 4. LLM judges and calibration

**4.1 The judge must see what the user saw.** The agent was told not to repeat result tables in its prose because
the UI shows them as cards, but the judge saw only the prose. It then penalised answers for "missing numbers" that
were on screen. Give the judge the answer, the clarifying question and options, and the result tables.
*(2026-12-21.)*

**4.2 Show the judge the answer's tables first, not every row.** An agent runs many exploratory queries, so dumping
every row buries the one table the answer relies on and blows the context. Put the tables the answer cites first, in
full up to a limit; give intermediate queries a short preview marked "not cited"; cap the total. *(2026-12-21.)*

**4.3 One generic rubric doesn't fit behaviour cases.** "Accurate and grounded in SQL results" is the wrong yardstick
for "should have asked" or "should have refused". Give the judge a behaviour-specific rubric. *(2026-12-21.)*

**4.4 A clarifying question is an answer.** If the judge sees an interrupted run as an empty answer, it scores every
good clarifying question zero. *(2026-12-21.)*

**4.5 Judge failures are not scores.** A rate-limited or unparseable judge call recorded as 0 looks like the agent
failed. Tag it as an error, exclude it from metrics, and retry it. *(2026-12-21.)*

**4.6 Calibrate judges against reference labels; report agreement, not vibes.** Measure true-positive and
true-negative rates and Cohen's kappa, then correct the judge's pass rate with Rogan-Gladen. A judge that passes
everything has a perfect TPR and is useless.

**4.7 LLM-assisted labeling works if it is grounded and honestly labeled.** A stronger model can propose labels by
re-running the key numbers against the database. A person then audits the borderline and policy cases. Report
exactly how many labels were human-audited; never mark a label as human-audited when it wasn't. *(2026-12-21.)*

**4.8 Labeling is a grader audit in disguise.** Writing 50 reference labels surfaced four grader/judge bugs (4.1,
4.3, 4.4, 3.5) before a single calibration number was computed. *(2026-12-21.)*

**4.9 Calibrate a judge per task type; one number hides two instruments.** The same LLM judge agreed with the
reference labels at kappa 0.67 on behaviour questions (clarify, refuse) and at kappa 0.02 on open analysis questions.
Pooled, it looked mediocre (0.15), which describes neither. Report agreement per tier and decide per tier whether the
judge can be used. *(2026-12-23.)*

**4.10 Holistic judges rubber-stamp analysis that is wrong by design.** On analysis questions, the judge passed answers
whose numbers were right but whose method was wrong: averages over partial years, fan-out joins, rankings built on a
handful of rows, conclusions the numbers contradict. Its scores sat between 0.6 and 0.75 for good and flawed answers
alike. Ask the judge about each known design flaw separately instead of for one overall score. *(2026-12-23.)*

**4.11 A threshold picked on the calibration labels is an optimistic number.** Moving the pass threshold from 0.5 to
0.8 lifted kappa from 0.02 to 0.40 on the same 21 answers. Any threshold, rubric or prompt change tuned on these labels
needs fresh labels to be measured honestly. *(2026-12-23.)*

**4.12 A claim verifier must use the same tolerance as the rest of the grading.** A verifier that re-ran queries and
compared exact values failed every good answer because prose rounds ("$481,143" for 481,142.73) and because it
re-derived counts with slightly different filters. Without a rounding tolerance and the same definitions as the
answer, it measures formatting, not truth. *(2026-12-23.)*

**4.13 Parse judge output defensively.** Models put text after the JSON they were asked for; a strict parser turns that
into a judge error. Read the first complete JSON value and ignore the rest. *(2026-12-23.)*

## 5. Statistics and experimental design

**5.1 One run proves little on a stochastic agent.** Run each case several times. One case asked for clarification
in 1 of 3 trials and answered directly in the other 2; any single run would have hidden that.

**5.2 Report pass@k and pass^k together.** pass@k (any trial passes) measures capability; pass^k (every trial passes)
measures reliability. Here, hard SQL passed at least once on 69% of cases but every time on only 23%.

**5.3 Use the unbiased estimators.** pass^k is C(c,k)/C(n,k), not (c/n)^k; the latter is biased when trials are few.

**5.4 Bootstrap over cases, not trials.** Trials of the same case are correlated, so resample cases to get
confidence intervals. Compare two configurations with a paired bootstrap on the same cases.

**5.5 Freeze one model and change one thing at a time.** The question is what made the agent better, not which model
is best. A bigger model would score higher and tell you nothing about your changes; a model swap is one extra row in
the report, not the result.

**5.6 A change made after the baseline confounds every later comparison.** Put such changes behind a flag, record the
flag in each run's trace, and run comparisons with the flag set to match the baseline. Then measure the change as
its own experiment. *(2026-12-21.)*

**5.7 Measure end to end, not per call.** Turning model reasoning off made single calls six times faster, but runs
used more tokens and failed more because of retries and loops. *(2026-12-20.)*

**5.8 Watch the tail, and cap it.** Median latency hides runaway cases: one trial ran 28 minutes and 134 SQL calls
while its siblings took 1 and 5 minutes. Report p90, and add a per-case time or tool-call budget.

**5.9 Weak models are good research subjects.** They fail often and in varied ways, which is what an evaluation
methodology needs to show it can detect, explain and fix.

**5.10 Write the decision rule before the run.** For each remaining experiment the runbook states in advance what
result changes what: adopt a prompt rule if the answer score's paired difference is above 0 and the SQL score drops
by no more than 0.05; keep a guard unless the behaviour score drops by more than 0.05. Deciding after seeing the
numbers invites picking whichever of several scores looks best. *(2026-12-23.)*

**5.11 A runtime cap changes behaviour: choose it from the tail, and grade a capped run as a fail.** One trial in 150
ran 134 queries for 28 minutes; the next worst used 34 queries and 6 minutes. A cap of 40 queries and 10 minutes
cuts only the runaway. A capped run gave the user no answer, so its correctness scores are 0 even when one of its
many queries happened to match gold. A budget stop should not trip the harness's "provider is failing" early
stop either: it is the agent's outcome, not an infrastructure error. *(2026-12-23.)*

**5.12 Read every "regressed" case before believing the regression.** A safety change to the prompt fixed the
case it targeted (a false "table removed" claim, 2 of 2 trials before, 0 of 3 after) and the paired comparison
listed two other cases as regressed. Reading them showed neither was caused by the change: one is a
1-trial flip in a case that is noisy in both arms, the other a case where the agent answers with a stated
default, which it did before the change too. With 3 trials per case, a single flip is within noise; the
pre-registered rule (keep the change unless the tier's pass rate drops by more than 0.05) decided it, and the
reading only checked that the rule was not hiding a new failure mode. *(2026-12-28.)*

## 6. Running evaluations

**6.1 Budget in requests, not just dollars.** Free tiers cap requests per day; each agent trial costs many model
calls. Estimate requests per trial before planning a run, or the cap will stop an experiment partway.
*(2026-12-21.)*

**6.2 Checkpoint every trial to disk as it finishes.** Append one line per trial, flush and fsync. A crash, a
rate limit or a reboot then costs only the trials in flight. *(2026-12-20.)*

**6.3 Make resume refuse mismatched settings.** Store the run's settings (model, preset, split, tiers, repeats) in the
checkpoint header. Refuse to resume with different ones; mixing them invalidates the run silently. *(2026-12-20.)*

**6.4 Infrastructure failures are crashes, not fails.** A 429 or a malformed API response must be recorded as crashed
and retried on resume, never scored as the agent failing. *(2026-12-21.)*

**6.5 Agent runs are network-bound; use threads, not cores.** Concurrency speeds things up, but it also inflates
per-run latency while workers share a rate limit. Compare latency only between runs with the same concurrency.
*(2026-12-20.)*

**6.6 Record the agent's whole output.** Store the final answer, every clarifying question with its offered options,
and every query with its table name, columns, true row count and a flag when stored rows are a prefix. Without these,
neither a judge nor a human can re-grade a run later. *(2026-12-21.)*

**6.7 Show only real context in the eval UI.** A trace viewer that shows mock or example files makes reviewers think
the agent saw them. Display exactly what was injected, and snapshot it per run, because config files change.

**6.8 Attribute latency before optimising.** A slow preset turned out to be almost entirely model latency in one
subagent's verification loop (about 20 queries over about 9 rounds), plus a chart nobody asked for. Find the loop
before tuning anything. *(2026-12-20.)*

**6.9 Re-score stored runs before paying to re-run them.** When grading rules change, the same stored answers can be
re-graded offline. First prove the re-grader reproduces the original scores exactly, then apply the new rules. Here
this showed the deterministic behaviour grader agreed with reference labels on only 62% of trials, with errors in
both directions, all without a single new model call. *(2026-12-21.)*

**6.10 Keep a complete event log per run; it makes the database repairable.** When the results schema gained new
fields, older runs were backfilled from their trace files instead of re-run: 149 runs, zero model calls. Back up
first, update a run only if its trace matches what is already stored, make the backfill idempotent, and verify it
independently of the code that wrote it. *(2026-12-21.)*

**6.11 Long runs must report progress step by step and stop themselves when the provider fails.** Print one line per
agent step and one scored line per finished trial, flushed immediately, so a stall or an error shows up within
seconds instead of in a summary hours later. Also stop the run after a few failures in a row: once a daily cap is hit
every later trial fails too, and an earlier run burned 87 of 99 scheduled trials as crashes before anyone noticed.
Unstarted trials stay unrecorded, so resume picks them up. *(2026-12-22.)*

**6.12 Get the stack trace before you fix a crash, and check whether crashes share a cause.** Runs kept dying
with "Expecting value: line 1 column 1", which reads like an empty reply from the model provider, so a retry was
added. Crashes continued. Lining up the trace files showed that every one of 17 crashes came right after a sub-agent
hit its tool-call limit, and the traceback pointed at the harness itself: it parsed every tool result as JSON, but
a blocked call returns plain text. One earlier crash blamed on an "API error" was the same bug. Two habits follow:
record a traceback tail with every crash, and before calling crashes "infrastructure noise", check whether they
cluster on one code path. Crashes that cluster are a bug, and silently dropping them biases the results toward the
easy cases. *(2026-12-22.)*

**6.13 An unfinished run is not a worse run.** The comparison script counted crashed trials as fails, so trials still
waiting on a rate-limited resume showed up as "regressions" of the new variant. Leave crashed trials out, list them,
and flag cases with fewer trials than planned (their pass^k is really pass^(k-1)). Also compare each score only on
the tiers it grades: a behaviour score that is constant on other tiers just dilutes the difference. *(2026-12-22.)*

**6.14 Record every behaviour-changing setting in the checkpoint itself.** A run interrupted mid-way left a
checkpoint whose prompt setting (a guard rule, set by an environment variable) was recorded nowhere. Its 5 trials
could not be attributed to either arm and had to be discarded. Now every setting that changes agent behaviour is an
explicit flag, written to the checkpoint header, and resume refuses a command whose settings differ. *(2026-12-23.)*

**6.15 New behaviour goes behind a flag that defaults to the baseline.** The run budget and a new answer rule both
default to off, so the baseline prompt is byte-identical when they are off (a test checks it), older checkpoints
mean what they meant, and each change is measured on its own before being combined. *(2026-12-23.)*

**6.16 One evaluator list for every runner.** The CLI and the web API each kept their own list of evaluators, so a
new check could reach one and silently not the other. Both now use one shared list, and a test asserts it.
*(2026-12-23.)*
