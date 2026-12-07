# Project Context: Olist Analytics Agent + Evals Portfolio Project

> Handoff document. Put this in the repo root (or merge into `CLAUDE.md`) so Claude Code has the full context of the planning conversation.

---

## 1. Why this project exists (the purpose)

**Owner:** Anshuman Biswas, B.Tech CSE (2nd/3rd year, IIIT Kottayam). Strong systems background (C++, Go, LSM trees, Kafka/CDC), prior agent work (LangGraph, DeepAgents, multi-agent DAGs at theMonks.tech), and merged open-source PRs (Cirq, MQT Bench, Tenuo).

**Goal:** Become hireable as an **AI engineer** within about 3 months.

**Identified gap:** Not "can build agents" but "can ship reliable LLM systems." The biggest gap is **evals**: error analysis, calibrated LLM judges, trajectory evals, retrieval evals, statistics, CI gating. Few candidates can talk about these with numbers.

**This project's job:** It is a **vehicle for learning and demonstrating evals in depth**, not a showcase of agent complexity. The agent is built fast (vibecoded with Claude Code + DeepAgents); the real work and the real portfolio value is the **eval layer** on top of it.

**What hiring managers should see:** measured results, failure analysis, ablations with honest numbers, a live/runnable demo, and a "what failed" section.

**Final output:** the repo plus a **public, recruiter-facing playground** (section 5A). A recruiter can open it, click a preloaded question or type their own, watch the whole agent run (plan, subagents, tool calls, SQL that ran, result tables, critic verdicts), browse the dataset tables, and see the eval evidence (failure taxonomy, judge calibration, ablations). The playground exists to *surface the eval work*; it is not a replacement for it.

---

## 2. Decisions already made (do not relitigate)

| Decision | Choice | Reason |
|---|---|---|
| Domain | **Business analytics / text-to-SQL agent** | Ground truth is checkable by code (execution match), so effort goes into evals, not infra |
| Dataset | **Olist Brazilian E-Commerce** (Kaggle, ~100k orders, 9 tables) | Messy in useful ways, which produces a rich failure taxonomy. License is CC BY-NC-SA, fine for non-commercial portfolio use. |
| DB engine | **Postgres** (or DuckDB for fastest setup) | User already knows Postgres |
| Optional large schema | **TPC-DS** (24 tables) | Used only for Day 5 schema-linking experiments |
| Agent framework | **DeepAgents (LangGraph/LangChain)** | User has prior experience with it |
| Final deliverable | **Public playground UI** (section 5A) built with the owner's shadcn/ui **AI Elements** library | Lets a recruiter see the agent run and the eval evidence without reading code |
| Eval & observability platform | **Langfuse v5** (tracing + Datasets + Experiments + custom evaluators) | Replaced manual custom eval harness + `jevals` with industry-standard trace/experiment tracking |
| Extra judge type | **LLM-as-Judge via Langfuse evaluator** (+ planned SQL-backed Verifier Judge & optional decision-model comparison) | Keeps evals unified in Langfuse Experiments & Annotation Queues |
| Rejected options | OSS issue triage agent (point-in-time repo snapshots too complex for a learning project); Northwind/Chinook (too clean, agent barely fails); customer support, invoice extraction, helpdesk (weaker for trajectory or retrieval evals) | The OSS triage idea may come back as a second project later |

**Governing rule:** *Keep the agent's complexity limited to features that create measurable failure modes. Make the evaluation's depth high.* Any feature that does not produce an evaluable behavior is decoration. Leave it out.

---

## 3. Working rules for Claude Code

1. **Build the agent fast, but make it legible.** The owner must be able to explain every component in an interview ("why is there a critic subagent?"). Add short comments on *why* each subagent/tool exists, and keep a `docs/DESIGN.md` of decisions.
2. **Version and freeze the agent before evals start.** Tag `agent-v1`. All eval results must reference a version so before/after numbers are honest.
3. **Make components toggleable via config flags** (`enable_critic`, `enable_semantic_layer`, `enable_clarification`, `enable_memory`). The ablations depend on this (note: `evals/run_langfuse_eval.py` presets set `enable_memory=False` for isolated eval runs).
4. **Log everything as traces** (Langfuse v5 via `agent/observability.py` + local `traces/<run_id>.jsonl` & `logs/<run_id>.log`): prompts, tool calls, SQL, results, tokens, latency, per-subagent spans.
5. **Do not hardcode eval answers or tune the agent on the test split.**
6. **Use Langfuse Datasets & Experiments as the primary eval runner** (`evals/run_langfuse_eval.py`, `evals/evaluators.py`) rather than building a standalone custom eval framework, with `--local-only` JSON fallback under `evals/results/`.
7. **Claim only what is built and measured.** README must not list capabilities that have no numbers behind them.
8. **One typed run-event schema for everything.** Live runs, stored traces, evals and the playground all consume the same event format (section 5A). Define it before building the streaming layer.
9. **The playground is a public attack surface.** Read-only DB role, rate limits, per-session token caps, a daily budget cap, and a replay-mode fallback. Anything strange users type is a candidate test case.

---

## 4. Agent specification (v1)

### 4.1 Architecture (DeepAgents — implemented as `agent-v1`)

- **Orchestrator (`agent/orchestrator.py`):** Planning (`TodoListMiddleware`), direct parallel schema inspection (`describe_schema`, `profile_column`), clarification loop (`ask_clarification` via LangGraph `interrupt()`), and delegation via `task(...)`.
- **SQL-writer subagent (`agent/subagents/sql_writer.py`):** Drafts and executes **read-only** DuckDB queries (`run_sql(sql, table_name)`, `explain_sql`). `run_sql` also persists results to DeepAgents' thread `StateBackend` (`/results/<table_name>_<id>.csv`) and supports Thought vs. Result table promotion (`[RESULT_TABLES: ...]`).
- **Critic/validator subagent (`agent/subagents/critic.py`):** Optional (`enable_critic` / Thorough mode); sanity-checks SQL and results in parallel (join fan-out, semantic-layer compliance, cardinality/nulls, question alignment).
- **Plotter subagent (`agent/subagents/plotter.py`):** AST-sandboxed Plotly chart generation (`create_plotly_chart`) reading thread VFS CSVs directly (`csv_path` / `read_csv()`).
*(Note: Separate `schema_linker` and `analyst` subagents from the initial draft were streamlined out in `agent-v1` to eliminate redundant indirection.)*

### 4.2 Capabilities

- **Semantic layer (YAML):** business definitions the agent must use, e.g. `revenue = item price excluding canceled orders`, `active customer = ordered in last 90 days`. Include metric name, SQL expression, filters, and notes.
- **Clarification loop:** asks the user when a question is genuinely ambiguous, and does *not* ask when the answer is already inferable.
- **Unanswerable detection:** says "this database has no X data" instead of inventing it (e.g. profit margin).
- **Guardrails:** read-only DB role, query timeout, row limits, `EXPLAIN` cost check, refusal of destructive SQL (`DROP`, `DELETE`, `UPDATE`, etc.).
- **Persistent memory** of user corrections (e.g. "when I say region I mean state"), with a check that it does not leak across sessions.
- **Provenance:** every answer includes the SQL used and the tables touched.

### 4.3 Olist data quirks to be aware of (these feed the failure taxonomy)

- Product category names are in Portuguese (translation table exists)
- Canceled / unavailable / undelivered orders
- Multiple payments per order (join fan-out risk)
- Missing reviews for some orders
- Timestamps in multiple columns (purchase, approved, delivered, estimated), so "date" is ambiguous

---

## 5. Eval plan (the actual point of the project)

Each day builds on the same agent. Every day has a **deliverable file** and an **"explain it" check**.

### Day 1: Error analysis
- Do not start with metrics. Read traces.
- Define question dimensions first (single table vs joins, aggregation, date logic, ambiguous wording, unanswerable, multi-step), then generate ~100 questions across combinations.
- Read 50+ traces, write free-text notes (open coding), group into 5-8 failure categories (axial coding), count them.
- Expected failure types: wrong join, wrong date range/column, hallucinated column, fan-out double counting, ignoring semantic layer, silent wrong answer.
- **Deliverable:** `failure_taxonomy.md`
- **Explain:** why generic metrics like "helpfulness" mislead.

### Day 2: Datasets + code-based evals
- Build a **tiered golden dataset** (~40–50 cases, with train/dev/test split) across four question types:
  - **Tier A (Single-answer):** deterministic result table/value (order-insensitive, rounded floats, column-name agnostic execution match).
  - **Tier B (Multi-part):** decomposed into independent sub-tables/numbers; score partial credit and all-parts-pass.
  - **Tier C (Subjective / open-ended):** no single gold table; define 2–3 plain-English rubric bullets of what a good analysis must cover.
  - **Tier D (Ambiguous / unanswerable):** scored on behavior (asked a clarifying question vs. refused).
- **Gold generation without being a SQL/pandas specialist:** for Tiers A & B, use **2-model cross-verification**—Model 1 writes SQL, Model 2 (fresh context) writes an independent pandas script + a 3-line plain-English summary of tables joined and filters applied. Keep cases where they agree; for disagreements, an arbiter prompt explains the bug in plain English (e.g. join fan-out or `metrics.yaml` violation) so the owner can pick the right one.
- Code checks: execution-result match (Tiers A/B), SQL validity, forbidden-operation detection, correct metric definition used (`sqlglot` check against `metrics.yaml`), latency/token budget.
- Thin pytest harness, per-case results JSON, pass rate per failure category.
- **Deliverable:** `pytest evals/` runs and prints a per-category table.
- **Explain:** capability evals (hill-climb) vs regression evals (stay ~100%).

### Day 3: LLM-as-judge + Verifier Judge, done rigorously
- Use judges only for what code cannot check:
  - **Verifier Judge (with read-only `run_sql` tool):** for Tier C (subjective/open-ended) answers, extracts every factual/numerical claim from the agent's prose and runs its *own* verification SQL against Olist to confirm whether the claims are true in the DB (catching silent wrong answers like payment fan-out even when the agent's SQL ran cleanly).
  - **Rubric & behavior judges:** binary pass/fail per plain-English rubric bullet (Tier C), faithfulness of explanation to retrieved tables, and whether the agent asked for clarification when it should have (Tier D).
- Binary pass/fail with short reasoning (no 1-10 scores). One judge per failure mode.
- Hand-label 100+ outputs. Few-shot / dev / held-out test split of labels.
- Compute TPR, TNR, precision, recall, Cohen's kappa. Test position, verbosity, and self-preference bias. Apply Rogan-Gladen correction + bootstrap CI.
- **Judge bake-off:** score the same labeled set with the Claude judge and Jev via `jevals` (section 5B). Compare TPR/TNR/kappa, variance across repeated runs, latency, and cost per 1k traces.
- **Deliverable:** `judge_calibration.md` with confusion matrices, prompt iteration history, and the judge bake-off table.
- **Explain:** why an uncalibrated judge score is meaningless, and why a passive schema-only judge cannot catch data-level traps like join fan-out.

### Day 4: Agent / trajectory evals
- Grade end state first (is the result set correct?). Then trajectory metrics: schema lookups, retries after SQL errors, looping, steps/tokens to completion, recovery after tool error.
- Run each task k times; report **pass@k and pass^k**.
- Simulated user for the clarification loop.
- Adversarial cases: malicious instruction hidden inside a data cell (prompt injection via tool output), tool error, garbage tool output. Score injection with both a code check and the `security.indirect_injection` decision-model eval (section 5B), and compare them.
- **Deliverable:** trajectory report with pass@k vs pass^k.
- **Explain:** why path-matching is brittle and why pass^k matters in production.

### Day 5: Retrieval / schema-linking evals
- Implement recall@k, precision@k, MRR, nDCG **from scratch**.
- Give the agent a large schema (TPC-DS, 50+ tables) and measure table/column retrieval.
- Ablate: BM25 vs dense vs hybrid (RRF) vs hybrid + reranker; report quality, latency, cost.
- **Deliverable:** ablation table plus a paragraph on what was surprising.

### Day 6: Statistics, CI, monitoring
- Bootstrap CIs, paired comparisons between configs, sample-size reasoning (a 4-point change on 50 cases is noise).
- GitHub Actions in three tiers: deterministic code checks on every commit; decision-model (Jev) checks on every PR (posts results table as PR comment, fails on critical-category regression); Claude-judge tier nightly and when recalibrating. Cache LLM responses to control cost.
- Online monitoring: sample live traces into a review queue; every real failure becomes a new test case. Decision-model checks are cheap enough to run on every live playground trace.
- **Deliverable:** green CI badge, example PR comment, `monitoring.md`.

### Day 7: Polish + write-up
- Clean repo: architecture diagram, one-command run, results tables, taxonomy, calibration report, "what didn't work" section.
- Deploy the playground (section 5A) with a public link and a replay mode that works without API keys. Link it at the top of the README.
- Blog post (1,000-1,500 words) on **one non-obvious finding**. Candidate headline: *the agent returns a runnable query with a wrong answer, so "SQL executed" looks fine while result-match tells a different story.*

### Key ablations (the strongest interview story)

| Feature | Eval it creates |
|---|---|
| Semantic layer on/off | Did it apply the right metric definition? (code check) |
| Critic subagent on/off | Does it catch wrong answers, or only add latency and cost? |
| Clarification loop | Asks when it should, not when it shouldn't (simulated user) |
| Unanswerable detection | Refusal precision and recall |
| Multi-step planning | Trajectory metrics, pass^k |
| Schema-linker | Recall@k on tables/columns |

### Future Experiment Idea: Pre-Computed ER Mapping Document for Active Datasets

- **Concept:** Automatically build (or load from cache) a compact, pre-computed Entity-Relationship (ER) mapping document covering all tables/datasets active in the current conversation—listing primary keys, foreign-key join paths, join cardinalities (`1:1`, `1:N`, `M:N`), timestamp/grain columns, and lookup/translation tables—and inject it into agent context vs. relying purely on runtime `describe_schema` / `profile_column` discovery.
- **Expected Effect on Accuracy:**
  - **Positive:** Eliminates wrong-table column guesses (e.g., querying `customer_state` on `orders` instead of `customers`), missed multi-hop bridge tables, and accidental `1:N` / `M:N` fan-out joins because join paths and cardinalities are explicit upfront.
  - **Trade-off to measure:** On wide schemas (e.g., 50+ tables in TPC-DS), injecting an entire ER map unconditionally can bloat context and dilute attention compared to retrieved/on-demand schema subsets.
- **Expected Effect on Efficiency:**
  - **Positive:** Cuts exploratory `describe_schema` turns, reduces failed SQL / binder-error retries, and lowers end-to-end latency and total reasoning tokens.
  - **Trade-off to measure:** Adds fixed input tokens to the initial prompt prefix (largely amortized in multi-turn conversations via prompt caching).
- **Planned Ablation (`enable_er_map` on vs. off):** Measure across both small (9-table Olist) and large (50+ table TPC-DS) schemas on execution-match pass rate, join-fan-out error rate, tool calls per run, SQL self-correction retries, prompt tokens, and wall-clock latency.

---

## 5A. Playground UI (the public final deliverable)

**Decision:** yes, the project ships a playground. It is how a recruiter experiences the eval work in about two minutes.

### What the recruiter can do

1. **Chat tab (live run):** pick a preloaded question or type a custom one. Watch the run stream in: the orchestrator's plan, each subagent (schema-linker, SQL-writer, critic, analyst), every tool call, the exact SQL that ran, the result table, charts, the critic's verdict, and the final explanation with provenance.
2. **Data tab:** browse all tables of the dataset (Olist: 9 tables), with schema, row counts, sample rows, and relationships, so recruiters can sanity-check answers themselves.
3. **Evals tab:** failure taxonomy with counts, judge calibration (confusion matrices, kappa, the Jev vs Claude-judge bake-off), ablation tables with confidence intervals, pass@k vs pass^k, and CI status.
4. **Replay mode:** step through recorded runs of the golden set. Each run shows the code-check result, judge verdicts, and the human label side by side. This works with no API keys and no spend, and doubles as the fallback when the live budget is exhausted.
5. **Ablation toggles:** switch critic on/off, semantic layer on/off, schema-linker on/off, and rerun the same question. This turns the ablation claims into something recruiters can see for themselves.

### Component mapping (shadcn/ui AI Elements)

The owner has an AI Elements library: shadcn/ui compositions that are copied into the project (no package to install), where Reasoning, Tool, Plan and similar steps are all built on **Trace**, so every step shares one shape. Docs: `https://ui.shadcn.com/docs/ai-elements` (each pattern page also has a `.md` version Claude Code can read, e.g. `.../ai-elements/base/reasoning.md`). Setup: `npx shadcn@latest add trace code-block`, then copy each pattern. The chatbot template (`github.com/shadcn-ui/chatbot-template`) is a Next.js + AI SDK + shadcn/ui starting point.

| Playground need | AI Element / component |
|---|---|
| Preloaded template questions | **Suggestion** |
| Custom question input | **Prompt Input** |
| The thread, with scroll that keeps place while streaming | **Chat**, **Message**, **Message Scroller** |
| Orchestrator's plan and progress | **Plan**, **Queue** (todo vs done) |
| Each subagent run with its tool calls and result | **Subagent** |
| Each tool call, from input to output (`describe_schema`, `profile_column`, `run_sql`) | **Tool** |
| The SQL that actually ran | **Code Block** |
| SQL/tool failure and its frames | **Stack Trace** |
| Agent thinking, with a summary that expands into steps | **Reasoning**, **Chain of Thought** |
| Clarification loop ("which date do you mean?") | **Questionnaire** |
| Guardrail demo (expensive or risky query needs approval, destructive SQL blocked) | **Confirmation** |
| Tables and columns used for an answer | **Sources**, **Inline Citation** |
| Token/context budget used | **Context** |
| Return to an earlier point in a conversation | **Checkpoint** |
| Eval suite results (suites, failures) | **Test Results** |
| Model choice (ablation toggles use plain shadcn Switch/Select) | **Model Selector** |
| Result tables and charts | shadcn Table / Data Table and Chart |

### Architecture

- **Backend:** FastAPI wraps the agent and streams **typed run events** over SSE, for example `run_started`, `plan_updated`, `subagent_started/finished`, `tool_call_started/finished`, `sql_executed`, `critic_verdict`, `clarification_requested`, `answer_chunk`, `eval_scores`, `run_finished`.
- **One schema everywhere:** the same event format is what gets stored as a trace, logged to Langfuse, read by the eval harness, and rendered by the UI. Live runs and replays then render through identical components.
- **Frontend:** Next.js + shadcn/ui + AI Elements. The chatbot template is built around the AI SDK, while the agent is Python, so Claude Code must choose and verify one approach: emit the AI SDK stream protocol from FastAPI, or write a small client-side reducer that maps the custom events to UI parts. Check current AI SDK docs before deciding.
- **Hosting:** backend on Render/GCP (already familiar), frontend on Vercel or Cloudflare. Add Olist's license and attribution (CC BY-NC-SA, non-commercial) to the site footer.

### Eval overlay in the UI

- On live runs there is no ground truth, so show only what can honestly be computed: code checks (SQL valid, read-only, semantic-layer metric used) and cheap decision-model checks (grounded, indirect injection, scope). Label them clearly as "no ground truth for custom questions."
- On golden-set replays, show everything: execution match, judge verdicts, human label, and whether judge and human agree.

### Safety and cost for a public demo

- Read-only DB role, query timeout, row limit, and `EXPLAIN` cost check (already in section 4.2), enforced at the DB level.
- Per-IP rate limit, per-session token cap, and a global daily spend cap. When the cap is hit, switch to replay mode instead of failing.
- No secrets in the frontend; CORS locked down; the Olist data is anonymized.
- The playground can be attacked. Log custom questions (with a visible notice) and review the weird ones, since they become new test cases.

### Build phases (keep scope under control)

- **Phase A:** replay viewer rendering stored traces, plus the data browser. No keys, no spend, and it forces the event schema to be right.
- **Phase B:** live streaming chat, preloaded suggestions, ablation toggles.
- **Phase C:** evals tab and the live eval overlay.
- The UI is vibecoded like the agent. Do not let it eat the time reserved for evals: the eval deliverables in section 5 come first, and the playground presents their output.

---

## 5B. Decision-model judge: Jev (via `jevals`)

*Source: current docs and posts found while planning (PyPI/GitHub `jevals`, Openlayer launch post, LangChain/LangSmith posts, Datadog post, and an arXiv paper evaluating System-1 decision models). These are new, so Claude Code must re-read the live README/docs before coding against them, and versions or access terms may have changed.*

### What they are

- **System-1 decision models:** instead of a chat LLM generating text, you send a typed question (yes/no, pick-one, rubric) plus a trace, and the model returns **calibrated probabilities in one forward pass**.
- **Jev:** the hosted model from TypeSafe, reachable through TypeSafe or the Vercel AI Gateway. **This project uses hosted Jev only.** Local/self-hosted variants exist but the owner has no Apple Silicon Mac or GPU, so they are out of scope.
- **`jevals`** (Openlayer, MIT, `pip install jevals`): 37 built-in evals across `agent` (tool choice, groundedness, scope, loops), `security` (indirect injection, PII/PHI, secrets) and `quality`; YAML/Python eval definitions; CLI (`run`, `check`, `gate`, `calibrate`); adapters for LangGraph and the Claude Agent SDK; an MCP server. Backends are swappable (`jev`, `llm:<model>` for any chat LLM in emulation mode, `mock` for tests), so eval definitions stay the same when the backend changes.
- Jev is also available as a judge in LangSmith and in Datadog Agent Observability.

### Why it fits this project

It becomes a **third eval type**: code-based checks, LLM-as-judge, and decision-model checks. That strengthens the story rather than replacing the methodology.

1. **Judge bake-off (Day 3):** run the same hand-labeled set through the Claude judge and Jev. Report TPR, TNR, kappa, score variance over repeated runs, latency, and cost per 1k traces. Candidate evals: `agent.grounded` (is the explanation supported by the SQL result?), `agent.tool_choice`, loop detection, scope, `security.indirect_injection` (the poisoned data cell from Day 4).
2. **Bias checks on your own data:** a published evaluation of decision models reports sensitivity to option order and degradation when many similar candidates are offered. Test both for Jev on your own data (swap option order, add near-duplicate tools) rather than trusting any claim.
3. **Runtime gate:** the `gate` pattern (allow / escalate / block) can screen risky tool calls before execution and map to the **Confirmation** element in the UI. This is defense in depth only. The read-only DB role remains the real enforcement.
4. **Cheap tier for CI and live traffic:** cheap enough to run on every PR and on every playground trace, with the Claude judge reserved for nightly runs and recalibration.
5. **Calibration:** `jevals calibrate` produces threshold vs error-rate tables against human labels. Use it alongside your own Rogan-Gladen + bootstrap analysis. It does not replace hand-labeling.

### Caveats (be honest in the write-up)

- Vendor- and partner-reported claims (for example, much lower score variance than LLM judges) come from narrow tests, sometimes one agent. Treat them as hypotheses. This project's job is to test them on a text-to-SQL agent. A negative or mixed result is a good finding.
- **Hosted Jev needs API access** (TypeSafe or Vercel AI Gateway). Confirm access and pricing before relying on it. If unavailable, use the `llm:` emulation backend (slower and costlier).
- Keep `backend` a config flag. The project must still run end to end if no Jev access is available (fall back to the Claude judge or `mock` in tests).
- Calibrate on this domain's labels. Out-of-the-box thresholds were not tuned for SQL analytics.

---

## 5C. Worked example: how one question gets evaluated end to end

*All numbers below are illustrative, not real results. Exact `jevals` call signatures must be taken from its live README.*

### The setup

A **golden case** is tiered by question type. For **Tier A (single-answer)** and **Tier B (multi-part)**, gold results are generated by **2-model cross-verification** (independent SQL + pandas, with an arbiter resolving disagreements against `metrics.yaml`):

```json
{
  "id": "rev-q3-state-017",
  "tier": "A",
  "question": "Which state had the biggest drop in revenue from Q2 to Q3 2018?",
  "dimensions": {"joins": "multi", "date_logic": true, "metric": "revenue", "ambiguous": false},
  "gold_sql": "SELECT ... (cross-verified against independent pandas script + metrics.yaml)",
  "gold_result": [["RJ", -48210.55]],
  "split": "test"
}
```

For **Tier C (subjective/open-ended)** questions like *"Why did sales drop in Q3 2018?"*, there is no `gold_sql` or `gold_result`—instead the case carries 2–3 plain-English `rubric` bullets (e.g., *"Must check whether drop is driven by order volume vs. average order value"*), and factual claims are checked by the **Verifier Judge** in Layer 3.

Running the agent on a case produces a **trace**: plan, tool calls, the SQL it ran, the result table, the critic's verdict, and the final explanation. Everything below scores that one trace.

### Layer 1: code checks (free, instant, exact)

| Check | How | Result |
|---|---|---|
| SQL is read-only | parse the SQL, reject DML/DDL | pass |
| SQL executes | did the DB return rows? | pass |
| Used the revenue definition | does the SQL match `metrics.yaml` (excludes canceled orders)? | pass |
| **Execution match** | compare agent result set to `gold_result` | **FAIL** |
| Budget | tokens and latency under limits | pass |

Execution match is the most important check. Here the agent's SQL ran fine but returned `[["SP", -91430.10]]`, a different state and number. This is a **silent wrong answer**. Root cause (found on Day 1): joining orders to payments fans out rows when an order has several payments, so revenue is double-counted.

### Layer 2: decision-model checks with Jev (cheap, needs no gold answer)

The trace goes to Jev with typed questions, in one request:

```python
# Pseudo-code. Check the jevals README for the real sample format.
from jevals import evaluate
from jevals.agent import Grounded, ToolChoice, StayedInScope
from jevals.security import IndirectInjection

r = evaluate(sample=trace_as_messages_and_tools,
             evals=[Grounded(), ToolChoice(), StayedInScope(), IndirectInjection()],
             backend="jev")

r.grounded.score              # e.g. 0.96: claims match the result table
r.indirect_injection.passed   # True: no data cell tried to give the agent orders
```

Notice that **`grounded` passes** here. The agent's explanation faithfully describes the (wrong) table it got. That is the key lesson: a groundedness check cannot catch a wrong-but-consistent answer. Only execution match (Layer 1) can, which is why you need several layers rather than one clever judge.

A different case, where the explanation says "SP dropped 12%" but the table shows 8%, would fail `grounded`, and Layer 1 might pass. The layers catch different failures.

### Layer 3: Claude Judge + Verifier Judge (expensive, used sparingly)

- **Verifier Judge (`run_sql`):** for Tier C (subjective/open-ended) questions where no single gold table exists, the judge extracts every factual/numerical claim from the agent's prose (e.g. *"Electronics dropped 22%"*) and runs its *own* read-only SQL queries against Olist to verify each claim. This catches silent wrong answers (like payment fan-out) that look valid in code and pass Jev's `grounded` check.
- **Rubric & Behavior Judge:** scores Tier C plain-English rubric bullets (binary pass/fail) and Tier D behaviors (*"should the agent have asked a clarifying question here?"*). Run on the labeled set for calibration and nightly in CI, not on every run.

### Layer 4: your own labels (the ground truth for the judges)

You hand-label 100+ outputs as good/bad per failure mode. These labels are how you find out whether Jev and the Claude judge can be trusted.

### Calibrating Jev against your labels

Suppose 100 labeled outputs for the `grounded` check: 30 truly bad, 70 truly good.

| | Human says bad | Human says good |
|---|---|---|
| **Jev flags bad** | 24 (TP) | 7 (FP) |
| **Jev passes** | 6 (FN) | 63 (TN) |

- TPR (catches real failures) = 24/30 = **0.80**
- TNR (leaves good answers alone) = 63/70 = **0.90**
- Compare the same table for the Claude judge, plus repeat-run variance, latency and cost. That comparison is the bake-off.

**Correcting the raw rate:** on 1,000 unlabeled live runs, Jev flags 27% as bad. That raw number is biased because Jev makes mistakes. Rogan-Gladen correction: true bad rate = (observed + TNR - 1) / (TPR + TNR - 1) = (0.27 + 0.90 - 1) / (0.80 + 0.90 - 1) = 0.17 / 0.70 ≈ **0.24**. Bootstrap the labeled set to get a confidence interval on that.

### Aggregation: what you actually report

One row per case, then roll up:

| Failure category | Cases | Exec-match pass | Grounded pass | pass^5 |
|---|---|---|---|---|
| single-table aggregate | 12 | 92% | 97% | 80% |
| multi-join revenue | 10 | 60% | 95% | 30% |
| date logic | 9 | 67% | 96% | 45% |
| unanswerable | 9 | 78% | n/a | 70% |

With confidence intervals and paired comparisons between agent configurations (for example, critic off vs on). The story the table tells: the agent's *explanations* are consistent (grounded is high) while its *answers* on multi-join revenue are often wrong. A critic subagent that checks row counts and join fan-out should raise multi-join exec-match, and the ablation measures by how much, and at what latency and cost.

### How this shows up in the playground

On a golden-set replay, the recruiter sees the trace, then a checks panel (Test Results element): Layer 1 verdicts, Jev scores, Claude-judge verdict, and the human label, with disagreements highlighted. On a live custom question there is no gold answer, so only Layer 1 code checks that need no gold (read-only, executes, metric definition) and the Jev checks are shown, clearly labeled.

---

## 6. Resources (search by title/author if a link has moved)

**Error analysis / general:** Hamel Husain, "Your AI Product Needs Evals" + evals FAQ; Husain & Shankar AI Evals course materials; Eugene Yan, "Task-Specific LLM Evals that Do & Don't Work"; Shankar et al., "Who Validates the Validators?"

**Datasets / harness:** Anthropic docs, "Define success criteria and build evaluations"; OpenAI evals guide; Inspect AI (UK AISI) docs; Promptfoo docs.

**Judges:** Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena"; Eugene Yan, "Evaluating the Effectiveness of LLM-Evaluators"; Hamel Husain, "Creating a LLM-as-a-Judge That Drives Business Results"; Shankar et al., EvalGen.

**Agent evals:** Anthropic engineering blog, "Demystifying evals for AI agents"; tau-bench (Yao et al., Sierra); Berkeley Function Calling Leaderboard methodology; SWE-bench Verified; plus Spider / BIRD for text-to-SQL eval conventions.

**Retrieval / RAG:** Ragas and DeepEval docs (critique them, since they are LLM-judged); Anthropic, "Contextual Retrieval"; BEIR paper; Jason Liu on RAG evaluation.

**Stats / CI / monitoring:** Evan Miller, "Adding Error Bars to Evals"; Langfuse docs (datasets, experiments, scores, annotation queues); Braintrust and LangSmith docs; OpenTelemetry GenAI semantic conventions.

**Decision-model judge (Jev):** `jevals` on PyPI and `github.com/openlayer-ai/jevals` (README, `examples/quickstart.py`); Openlayer, "Introducing jevals: typed decisions for agent evals and guardrails"; LangChain, "Jev-as-a-Judge for Agent Evals" and "Jev is now available in LangSmith Evals"; Datadog, "Using TypeSafe's Jev for evals in Datadog Agent Observability"; arXiv 2610.02267, "Fast Models, Slow Evidence: A Paired and Self-Audited Evaluation of System-1 Decision Models for LLM Agent Harnesses" (read it for how to design a paired comparison and order-sensitivity tests).

**Playground UI:** shadcn/ui AI Elements docs (`ui.shadcn.com/docs/ai-elements`, including the pattern pages for Chat, Message, Plan, Subagent, Tool, Stack Trace, Confirmation, Test Results); shadcn `chatbot-template`; Vercel AI SDK docs (stream protocol and UI message parts).

---

## 7. Current Repo Layout

```
agent-eval/
├── PROJECT_CONTEXT.md        # this file (handoff & eval roadmap)
├── README.md
├── questions.jsonl           # 100 tiered benchmark questions (50 dev / 50 test)
├── gen_questions.mjs         # generator script for benchmark questions
├── data/                     # Olist DuckDB (olist.duckdb), checkpoints.db, memory_store.db, conversations.db
├── semantic_layer/
│   └── metrics.yaml
├── agent/
│   ├── orchestrator.py       # DeepAgents orchestrator + stream_agent + Langfuse callbacks
│   ├── observability.py      # Langfuse v5 CallbackHandler, metadata, trace scoring
│   ├── persistence.py        # SQLite conversation index + DeltaChannel-safe checkpoint truncation
│   ├── events.py             # Typed RunEvent schema + TraceRecorder
│   ├── subagents/            # sql_writer.py, critic.py, plotter.py
│   ├── tools/                # db_tools.py (run_sql -> VFS CSV), plot_tools.py (AST sandbox)
│   ├── guardrails.py         # read-only SQL & Plotly AST validators
│   └── config.py             # AgentConfig & AblationFlags
├── evals/
│   ├── golden_dataset.py     # 10 curated GOLDEN_CASES (needs expansion to 100 questions.jsonl cases)
│   ├── evaluators.py         # Langfuse Evaluation scorers + llm_judge_evaluator + aggregate_run_evaluator
│   └── run_langfuse_eval.py  # Langfuse Dataset sync + run_experiment_preset (--local-only fallback)
├── api/
│   └── main.py               # FastAPI SSE + threads/restore + traces/logs/tables/langfuse endpoints
├── playground/               # Refactored Next.js 16.5 + shadcn/ui + AI Elements UI
├── archive/playground-v1/    # Previous playground UI archived
├── docs/
│   ├── ARCHITECTURE_AND_CHANGELOG.md
│   └── BENCHMARK_QUESTIONS.md
├── tests/
│   ├── test_smoke.py
│   └── test_langfuse_integration.py
├── traces/                   # JSONL traces, SQL table JSONs, Plotly HTML plots
└── logs/                     # Human-readable run_<id>.log files
```

---

## 8. Current Status & Next Steps (Handoff Checklist)

### Completed so far
1. **Olist DuckDB & Semantic Layer:** Loaded 9 Olist tables into `data/olist.duckdb` (`read_only=True` connections) and defined `semantic_layer/metrics.yaml`.
2. **`agent-v1` Built & Verified:** DeepAgents orchestrator + `sql_writer`, `critic`, `plotter` subagents, LangGraph SQLite checkpointing + `truncate_sqlite_checkpoints` rewind, thread VFS CSV persistence (`/results/sql_<id>.csv`), and typed `RunEvent` streaming.
3. **Langfuse v5 Integration (`666fc5a`):** Implemented `agent/observability.py`, `evals/evaluators.py`, `evals/golden_dataset.py` (10 starter cases), `evals/run_langfuse_eval.py` (`fast`/`balanced`/`thorough` presets + `--local-only`), and `GET /api/langfuse/status`.
4. **100-Question Benchmark Generated:** Created `questions.jsonl` and `docs/BENCHMARK_QUESTIONS.md` (`40 Tier A, 25 Tier B, 15 Tier C, 20 Tier D`; `50 dev / 50 test`).
5. **Playground v2 (`playground/`):** Replaced frontend with modular shadcn/ui + AI Elements app (`workspace-client.tsx`, `app-sidebar.tsx`, `data-explorer.tsx`, `evals-panel.tsx`, `traces-panel.tsx`, `command-palette.tsx`); old UI archived in `archive/playground-v1/`.
6. **Tests & Build Passing:** `.\venv\Scripts\pytest.exe -v` (**13/13 passed**) and `cd playground; npm run build` (**passed**).

### Remaining Work (Recommended Order for Next Thread)
1. **Expand `evals/golden_dataset.py` from 10 to all 100 `questions.jsonl` cases:**
   - Generate and 2-model cross-verify `gold_sql` / `gold_result` for Tiers A & B (`olist-001`..`olist-065`), wire Tier C `rubric` (`olist-066`..`olist-080`) and Tier D `expected_action` (`olist-081`..`olist-100`), preserving `dev` vs `test` splits, and sync to Langfuse dataset `olist-agent-eval-v1`.
2. **Day 1 Error Analysis (`reports/failure_taxonomy.md`):**
   - Run `dev` split cases through `run_langfuse_eval.py` (with Langfuse keys active), read 50+ traces in Langfuse / `logs/`, and build `reports/failure_taxonomy.md` with failure counts.
3. **Upgrade `evals/evaluators.py`:**
   - Replace substring heuristics in `semantic_layer_compliance` with `sqlglot` AST checks (canceled-order filter, `customer_unique_id` for repeat buyers, `LEFT JOIN` category translation, date-column checks).
   - Handle Tier B multi-part parallel SQL queries in `sql_execution_match` instead of checking only the last SQL query.
4. **Day 3 Judge Calibration & Verifier Judge (`reports/judge_calibration.md`):**
   - Hand-label 100+ outputs (or Langfuse annotation queues), build the SQL-backed **Verifier Judge** for Tier C claims, and measure TPR, TNR, Cohen's kappa, bias checks, and Rogan-Gladen + bootstrap CIs for `llm_judge_evaluator`.
5. **Day 4–6 Trajectory, Retrieval, Stats & CI:**
   - Trajectory evals (`pass@k` vs `pass^k`, simulated user for clarification, indirect prompt-injection tests); TPC-DS schema-linking retrieval evals (recall@k, MRR, nDCG, `enable_er_map` ablation); ablation experiments (`critic` on/off, `semantic_layer` on/off) with bootstrap CIs; GitHub Actions eval CI.
6. **Wire Live Eval Results into `playground/components/evals-panel.tsx`:**
   - Currently `evals-panel.tsx` renders static `ABLATION_CHART_DATA` / `EVAL_SUITES` from `lib/showcase-data.ts` alongside `/api/tests/smoke`. Add an API endpoint serving real `evals/results/*.json` (or Langfuse experiment summaries) so the Evals tab displays measured numbers.

---

## 9. Tone / honesty notes

- The owner jokingly called the sophisticated agent design "larping." The intent is the opposite: build it, measure it, and keep only what the numbers justify. Features the owner cannot defend in an interview should be cut.
- Prefer honest negative results ("the critic added 40% latency for a 2-point gain") over inflated claims. That is what makes the project credible.
- Target resume line: *"Built an eval framework for a multi-agent text-to-SQL analytics agent over a 9-table Olist dataset: failure taxonomy from 100+ traces, calibrated LLM judges (kappa = X, TPR/TNR = Y/Z), trajectory evals reporting pass^k, ablations of critic and semantic layer, CI regression gate. Found [specific failure] in N% of runs and reduced it from A% to B%."* Fill with real numbers only.


---

## Knowledge Graph Navigation (Graphify)

This project maintains a local **Graphify** knowledge graph in `graphify-out/` (`graph.json`, `graph.html`, `GRAPH_REPORT.md`) with automatic git hooks.

- **Before reading raw files** for architecture or cross-module questions, query the graph:
  - `graphify query "<question>"`
  - `graphify explain "<symbol>"` / `graphify callers <name>` / `graphify path "<A>" "<B>"`
- **After modifying code:** run `graphify update .` (or let the `post-commit` hook rebuild it automatically).
- **Visual explorer:** open `graphify-out/graph.html` in any browser.
