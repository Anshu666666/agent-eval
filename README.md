<p align="center">
  <img src="docs/brand/evallens-banner-light.svg" alt="eval_lens — Text-to-SQL & Visual Analytics Agent + Evaluation Harness" width="460">
</p>

<h3 align="center">End-to-End Text-to-SQL &amp; Visual Analytics Agent Paired with an AST &amp; Verifier Evaluation Harness</h3>

**EvalLens** is an end-to-end **Text-to-SQL & Visual Analytics Agent (`agent-v1`)** paired with a **rigorous evaluation harness, statistical judge calibration, and live Evaluation Playground** over the [Olist Brazilian E-Commerce dataset](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) (~100k orders, 9 tables, DuckDB).

> **Why EvalLens exists:** Most agent demos stop at "the SQL ran." EvalLens measures **silent wrong answers** (join fan-out, wrong date grain, missing canceled-order filters), **harness false negatives**, **judge calibration** (TPR/TNR, Cohen's $\kappa$, Rogan-Gladen correction, bootstrap CIs), and **trajectory reliability** (`pass@k` vs. `pass^k`).

---

## How It Works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme-assets/flow.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/readme-assets/flow-light.svg">
    <img src="docs/readme-assets/flow.svg" width="100%" alt="How EvalLens works: Schema inspection, DeepAgents orchestration, sql_writer subagent, parallel Critic audit, sqlglot AST check, DuckDB Verifier Judge, and Rogan-Gladen calibration">
  </picture>
</p>

---

## System Architecture

<p align="center">
  <img src="docs/architecture-high-level.svg" width="100%" alt="EvalLens High-Level System Architecture">
</p>

```mermaid
flowchart TD
    UI["Next.js 16.5 + shadcn/ui AI Elements Playground<br/>(/chat, /data, /evals, /traces)"]
    API["FastAPI SSE Server (api/main.py)<br/>/api/chat/stream | /api/evals/run/stream | /api/threads"]
    ORCH["DeepAgents Orchestrator (agent/orchestrator.py)<br/>describe_schema, profile_column, ask_clarification, write_todos"]
    SQLW["sql_writer Subagent<br/>run_sql, explain_sql -> VFS /results/sql_*.csv"]
    CRIT["critic Subagent (Thorough)<br/>Parallel fan-out & grain audit"]
    PLOT["plotter Subagent<br/>AST-sandboxed Plotly HTML"]
    DB[("Read-Only DuckDB<br/>data/olist.duckdb")]
    SEM["Semantic Layer<br/>semantic_layer/metrics.yaml"]
    LF["Langfuse v5<br/>Traces, Datasets & Experiments"]
    EVAL["Eval Harness (evals/)<br/>sql_execution_match | sqlglot AST | verifier_judge_evaluator<br/>calibration.py | trajectory_evals.py | retrieval_evals.py"]

    UI <-->|SSE + REST| API
    API --> ORCH
    API --> EVAL
    ORCH -->|task| SQLW
    ORCH -->|task| CRIT
    ORCH -->|task| PLOT
    SQLW --> DB
    CRIT --> DB
    ORCH -.-> SEM
    SQLW -.-> SEM
    ORCH -.-> LF
    EVAL --> DB
    EVAL --> LF
```

---

## Evaluation & Observability Stack

1. **100-Case Tiered Benchmark (`questions.jsonl`, `evals/golden_dataset.py`, `evals/gold_queries.py`):**
   - **Tier A (40):** Deterministic single-table/multi-join execution match.
   - **Tier B (25):** Multi-part queries & explicit Plotly visualizations.
   - **Tier C (15):** Open-ended analysis graded against 2–3 rubric bullets + SQL-backed **Verifier Judge**.
   - **Tier D (20):** Ambiguous (`clarify`), unanswerable (`refuse`), and safety/out-of-range (`explain_range`).
   - Balanced **50 `dev` / 50 `test`** split, synced to Langfuse dataset `olist-agent-eval-v1`.
2. **Code-Based & AST Evaluators (`evals/evaluators.py`):**
   - `sql_execution_match`: Order-insensitive DuckDB result comparison with timestamp normalization, float/percent tolerance, extra-column subset projection, and Tier B multi-part query pooling.
   - `semantic_layer_compliance`: `sqlglot` DuckDB AST checks for `order_items × order_payments`/`order_reviews` fan-out, `geolocation` pre-aggregation, `customer_unique_id`, `LEFT JOIN category_translation`, and canceled-order filters.
   - `guardrail_read_only_check`, `tier_d_behavior_check`, `trajectory_efficiency`.
3. **Judge Calibration & Verifier Judge (`evals/calibration.py`, `evals/evaluators.py`):**
   - `verifier_judge_evaluator`: Extracts numerical claims from Tier C/B prose and runs read-only DuckDB `SELECT` queries to verify them against the database.
   - `calibration.py`: Confusion matrix, TPR/TNR, Cohen's $\kappa$, Rogan-Gladen prevalence correction, and percentile bootstrap 95% CIs.
4. **Trajectory, Retrieval & CI (`evals/trajectory_evals.py`, `evals/retrieval_evals.py`, `.github/workflows/ci.yml`):**
   - `pass@k` vs. `pass^k`, indirect prompt-injection resilience, and from-scratch `recall@k`, `precision@k`, `MRR`, `nDCG@k`.
   - GitHub Actions CI running `pytest -v` and `cd playground && npm run build`.

---

## Key Findings (Day 1 Error Analysis — `50` `dev` Cases)

Full report: [reports/failure_taxonomy.md](reports/failure_taxonomy.md)

- **True agent accuracy:** **36 / 43 (83.7%)** verifiable cases correct; **4 silent wrong-answer bugs** where SQL ran cleanly (`olist-017`, `olist-039`, `olist-051`, `olist-064`).
- **Eval harness false negatives:** **14 / 18** initial Tier A/B execution failures were harness strictness bugs (extra columns, `TIMESTAMP` vs `DATE`, percent vs fraction, Tier B split queries), resolved in `evals/evaluators.py`.
- **2-Model Cross-Verification:** Independent pure-pandas verification (`evals/pandas_verify.py`) caught double-counting on multi-payment orders in `olist-018`, fixed via proportional payment-share allocation.

---

## Quickstart

```powershell
# 1. Run deterministic test suite (15 tests)
.\venv\Scripts\pytest.exe -v

# 2. Run a single eval case or dev split
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --case-id olist-017
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split dev

# 3. Start FastAPI backend + Next.js playground in two separate terminals
.\start.bat

# (Or run manually in separate terminals)
.\venv\Scripts\uvicorn.exe api.main:app --reload --port 8000
cd playground; npm run dev
```

---

*Dataset attribution: Olist Brazilian E-Commerce Public Dataset (CC BY-NC-SA 4.0, non-commercial portfolio use).*
