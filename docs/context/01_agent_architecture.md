# 01 — Agent Architecture & Persistence

## Topology (`agent/`)

- **Orchestrator (`agent/orchestrator.py`):** `create_deep_agent` via DeepAgents/LangGraph over OpenRouter (`ChatOpenAI`, `parallel_tool_calls=True`, `temperature=0.0`, `max_tokens=16384` — raised from 4096 after reasoning-model truncation; empty subagent output / empty final answer now emit `run_warning` and persist as eval `status=error` with `EMPTY_ANSWER`).
  - Direct tools: `describe_schema`, `profile_column`, `ask_clarification` (LangGraph `interrupt()`).
  - Native middleware: `TodoListMiddleware`, `SemanticContextMiddleware`, `SchemaAttachmentMiddleware`.
  - Disables filesystem discovery/shell tools and default `general-purpose` subagent so work routes strictly through typed DB/plot tools.
- **Subagents (`agent/subagents/`):**
  - `sql_writer` (`sql_writer.py`): `run_sql`, `explain_sql`. Writes CSV copies to DeepAgents thread `StateBackend` VFS (`/results/sql_<id>.csv`).
  - `critic` (`critic.py`, enabled when `enable_critic=True` / `thorough` preset): parallel fan-out, grain, cardinality, and semantic-layer audit returning `VERDICT: PASS|FAIL`.
  - `plotter` (`plotter.py`): AST-sandboxed Plotly HTML (`create_plotly_chart`) reading thread VFS CSVs via `csv_path` / `read_csv()`.
- **Config (`agent/config.py`):** `AgentConfig` (`OLLIST_MODEL`, default `nvidia/nemotron-3.5-lightning:free`, `enable_semantic_layer=True`, `enable_critic=False`, `enable_clarification=True`, `enable_memory=True`). Evals override `enable_memory=False` for run isolation. Prompt and budget flags, all recorded in the trace's `run_started` flags:
  - `write_guard` (env `OLLIST_WRITE_GUARD`, default on): two orchestrator rules, read-only access and report only tool-confirmed actions.
  - `cite_result_values` (env `OLLIST_CITE_VALUES`, default off): final-answer rules against retyping result numbers; appended only when on, so the default prompt is unchanged.
  - `max_sql_calls`, `max_run_seconds` (env `OLLIST_MAX_SQL_CALLS`, `OLLIST_MAX_RUN_SECONDS`, 0 = no limit): run budget. `stream_agent` closes the graph stream when reached, answers with a short notice, emits a `run_budget_exceeded` warning and finishes with status `budget_exceeded`.
- **Semantic layer (`semantic_layer/metrics.yaml`):** Canonical definitions for `revenue`, `gmv`, `order_count`, `average_order_value`, `active_customers`, `on_time_delivery_rate`, `average_review_score`, `customer_unique_id`, `LEFT JOIN category_translation`, valid-order filter (`NOT IN ('canceled', 'unavailable')`), and join fan-out warnings.
- **Guardrails (`agent/guardrails.py`, `agent/tools/db_tools.py`, `agent/tools/plot_tools.py`):**
  - `validate_read_only_sql`: blocks destructive/DDL/DML and multi-statement SQL; short-lived read-only DuckDB connections (`max_sql_rows=200`).
  - `validate_plotly_code`: allowlists `plotly*`, `pandas`, `math`, `statistics`, `json`; blocks OS/file/dunder primitives.
- **Observability (`agent/observability.py`, `agent/events.py`):**
  - Langfuse v5 `CallbackHandler` when `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` are set.
  - Typed `RunEvent` stream emitted by `stream_agent` and persisted to `traces/<run_id>.jsonl`, `traces/tables/<run_id>_<n>.json`, `traces/plots/plot_<id>.html`, and `logs/<run_id>.log`.
  - Concurrency-safe actor attribution (`_resolve_owner`) labels concurrent instances (`sql_writer #1`, `sql_writer #2`, `critic #1`).

## Local SQLite Databases (`data/`)

| DB file | Module | Purpose |
|---|---|---|
| `data/olist.duckdb` | `agent/tools/db_tools.py` | Read-only Olist dataset (~100k orders, 9 tables) |
| `data/checkpoints.db` | `agent/persistence.py` | LangGraph `SqliteSaver` (WAL) + DeltaChannel-safe `truncate_sqlite_checkpoints` |
| `data/memory_store.db` | `agent/persistence.py` | LangGraph `SqliteStore` backing `/memories/preferences.md` |
| `data/conversations.db` | `agent/persistence.py` | Thread index (`conversations` table, `run_ids_json`, `run_checkpoints_json`) |
| `data/evals.db` | `evals/store.py` | Persistent benchmark eval history (`eval_runs` table, `source`: `ui`\|`cli`) |

## Exact Knowledge & Tool Matrix (Verified Against Code)

| Actor | Tools available | Context injected (what it knows) | What it does NOT see / cannot do |
|---|---|---|---|
| **Orchestrator** (`agent/orchestrator.py`) | `describe_schema`, `profile_column`, `ask_clarification` (LangGraph `interrupt()`), `write_todos` (`TodoListMiddleware`), `task` (`SubAgentMiddleware`), memory `edit_file` (when `enable_memory=True`) | Base orchestrator prompt + `SemanticContextMiddleware` (injects `metrics.yaml` **once** + available DuckDB table names) + `<agent_memory>` (`/memories/preferences.md` when enabled). *No longer duplicated in `_build_orchestrator_prompt`.* | No `run_sql`, `explain_sql`, or `create_plotly_chart`; no shell/filesystem discovery (`ls`, `glob`, `grep`, `delete`, `execute` excluded); no `general-purpose` subagent. Must NOT prescribe SQL joins in `task(description=...)`. |
| **`sql_writer`** (`agent/subagents/sql_writer.py`) | `run_sql`, `explain_sql` | `SQL_WRITER_BASE_PROMPT` (dataset-agnostic) + `metrics.yaml` (when `enable_semantic_layer=True`) + `SubagentSchemaMiddleware` (`state["attached_schemas"]`: `row_count`, column `name`/`type` for `[TABLES: ...]`, or all tables on fallback) + orchestrator `task` brief. | No `describe_schema`, `profile_column`, `ask_clarification`, or plot tools. Does **not** see prior chat turns outside the task brief or live PK/FK constraints beyond `table_grains` in `metrics.yaml`. |
| **`critic`** (`agent/subagents/critic.py`, `thorough` / `enable_critic=True`) | `run_sql`, `describe_schema`, `profile_column` | `CRITIC_BASE_PROMPT` (dataset-agnostic audit checklist) + `metrics.yaml` (when enabled) + `SubagentSchemaMiddleware` (`attached_schemas`) + orchestrator `task` brief (must include exact SQL & rows). | No `explain_sql`, `ask_clarification`, or plot tools. Must batch 1–3 verification calls in parallel in one turn and start reply with `VERDICT: PASS|FAIL`. |
| **`plotter`** (`agent/subagents/plotter.py`) | `create_plotly_chart` | `PLOTTER_PROMPT` (AST-sandboxed Plotly rules, dark theme automatic) + orchestrator `task` brief (ideally naming `csv_path`) + thread `StateBackend` VFS (`/results/*.csv`, exposed via `df`, `read_csv()`, `latest_csv()`, `VFS_FILES`). | **No SQL or schema tools** (`run_sql`, `describe_schema`, `profile_column`), no `metrics.yaml`, no `SubagentSchemaMiddleware`, no OS/file/dunder imports. |

### Schema Attachment Note (`agent/middleware.py`)
- `SchemaAttachmentMiddleware` parses `[TABLES: t1, t2, ...]` from the orchestrator's `task` description (case-insensitive, requires the literal `TABLES:` prefix).
- If missing/malformed, it logs a warning and falls back to attaching **all** DuckDB table schemas (`row_count`, `name`, `type`).
- Note: `attached_schemas` currently carries **no SQL PK/FK or `1:N` cardinality metadata** — table grain and uniqueness live declaratively in `table_grains` inside `semantic_layer/metrics.yaml`.
