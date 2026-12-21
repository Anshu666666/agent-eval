# Olist Analytics Agent (`agent-v1`): Final Architecture & Session Changelog

> **Claude Code handoff:** For token-efficient context loading, start with [`CLAUDE.md`](../../CLAUDE.md) and the modular topic docs in [`docs/context/`](../context/). This file is kept as the full historical reference.
>
> Verified against the current codebase (`agent/`, `api/`, `evals/`, `playground/`, `semantic_layer/`, `docs/`, and `tests/`).

---

## 1. Final System Architecture

The system is a full-stack text-to-SQL and visual analytics agent built with **DeepAgents (`create_deep_agent`)** over **LangGraph / LangChain**, instrumented with **Langfuse v5** tracing & evaluation (`agent/observability.py`, `evals/`), served via **FastAPI SSE** (`api/main.py` on port `8000`), and consumed by a refactored **Next.js 16.5 + shadcn/ui AI Elements** playground (`playground/` on port `3000`; previous frontend archived in `archive/playground-v1/`).

```
User Query / Clarification Reply
        │
        ▼
Next.js Playground (`playground/app/page.tsx` -> `components/workspace-client.tsx`)
  • Collapsible AppSidebar + CommandPalette + ThemeToggle + ContextMeter
  • Effort Selector: Balanced (Default) / Thorough (With Critic) / Fast (Minimal Prompt)
  • Top-level live `write_todos` checklist (`PlanQueue`), Thought vs. Result table cards + expandable `Sheet` + CSV download, and `[[table:<name>]]` inline references
  • Collapsed-by-default Trace & CoT Timeline + Checkpoint Restore + Plotly Iframe
  • Tabs: Chat & Live Trace, Data Explorer, Evals & Tests (`evals-panel.tsx`), Traces (`traces-panel.tsx`)
        │  POST /api/chat/stream (SSE) / /api/threads/{id}/restore / /api/langfuse/status
        ▼
FastAPI Server (`api/main.py`)
  • Caches compiled agent bundles keyed by (model, ablation flags) for interrupt/resume
  • Serves DuckDB metadata, traces, raw run logs, SQL table artifacts, Langfuse status, and Plotly HTML/JS
        │
        ▼
DeepAgents Orchestrator (`agent/orchestrator.py`)
  • Model: ChatOpenAI pointed at OpenRouter (`parallel_tool_calls=True`)
  • Observability: Langfuse v5 `CallbackHandler` + trace tags/metadata/scores (`agent/observability.py`)
  • Direct Tools: `describe_schema`, `profile_column`, `ask_clarification` (LangGraph `interrupt()`)
  • Native Middleware: `TodoListMiddleware` (`write_todos`), `FilesystemMiddleware` (`/memories/`), `SubAgentMiddleware` (`task`)
  • Checkpointer: `SqliteSaver` (`data/checkpoints.db`, WAL) + safe DeltaChannel truncation (`truncate_sqlite_checkpoints`)
  • Cross-thread Memory: `CompositeBackend` (`/memories/` -> `SqliteStore` in `data/memory_store.db`, namespaced by `user_id`)
  • Conversation Index: `data/conversations.db` (`conversations` table with per-run `run_checkpoints_json`)
        │
        ├── task(subagent_type="sql_writer") ──► Read-only DuckDB (`run_sql(sql, table_name)`, `explain_sql`) -> VFS `/results/<table_name>_<id>.csv` (`[TABLES: ...]`, `[RESULT_TABLES: ...]`)
        ├── task(subagent_type="critic")     ──► Parallel audit (`run_sql`, `describe_schema`, `profile_column`) [Thorough / toggle]
        └── task(subagent_type="plotter")    ──► AST-sandboxed Plotly (`create_plotly_chart`) -> HTML
```

---

## 2. Core Components

### 2.1 Orchestrator (`agent/orchestrator.py` & `agent/config.py`)
- **Model & Provider (`build_chat_model`)**: Uses `ChatOpenAI` pointed at OpenRouter (`https://openrouter.ai/api/v1`) with `parallel_tool_calls=True`, `temperature=0.0`, `max_tokens=4096`.
- **Harness Profile (`_register_olist_profile`)**: Disables filesystem discovery/shell tools (`ls`, `glob`, `grep`, `delete`, `write_file`, `execute`) and disables DeepAgents' default `general-purpose` subagent so the agent routes schema and data work strictly through typed database and visualization tools.
- **Direct Schema Exploration**: `describe_schema` and `profile_column` are attached directly to the orchestrator (`agent/tools/db_tools.py`) so it inspects tables and column distributions in parallel before delegating SQL work.
- **Clarification Loop (`ask_clarification`)**: Always enabled on the orchestrator; pauses execution via LangGraph `interrupt({"type": "clarification_request", ...})` when a user request is genuinely ambiguous and resumes the exact thread checkpoint via `Command(resume=resume_value)`.
- **Native Task Planning (`TodoListMiddleware`)**: Emits `plan_updated` events only when `write_todos` is called on multi-step queries (never hardcoded).
- **Execution Modes & Ablation Flags (`AgentConfig` / `AblationFlags`)**:
  - **Balanced (Default)**: `enable_critic=False`, `enable_semantic_layer=True`, `enable_clarification=True`, `enable_memory=True`.
  - **Thorough**: `enable_critic=True`, `enable_semantic_layer=True`, `enable_clarification=True`, `enable_memory=True`.
  - **Fast**: `enable_critic=False`, `enable_semantic_layer=False`, `enable_clarification=True`, `enable_memory=True`.
  - Only `Critic Subagent` and `Semantic Layer (YAML)` are user-toggleable ablation switches; clarification and persistent SQLite memory remain always enabled.

### 2.2 Subagents (`agent/subagents/`)
| Subagent | File | Tools | Role |
|---|---|---|---|
| `sql_writer` | `agent/subagents/sql_writer.py` | `run_sql`, `explain_sql` | Translates questions + inspected schema (and active `metrics.yaml` when enabled) into read-only DuckDB `SELECT` / `WITH ... SELECT` queries. Enforces dataset-agnostic fan-out and grain safeguards. |
| `critic` | `agent/subagents/critic.py` | `run_sql`, `describe_schema`, `profile_column` | Independently audits SQL + returned results for join fan-out, semantic-layer compliance, cardinality/null issues, and question alignment. Instructed to batch all 1–3 verification checks in parallel in a single turn before returning `VERDICT: PASS` or `VERDICT: FAIL`. |
| `plotter` | `agent/subagents/plotter.py` | `create_plotly_chart` | Generates interactive Plotly HTML visuals from verified data rows passed by the orchestrator using an AST-validated Python sandbox (`validate_plotly_code`). |

### 2.3 Tools, Guardrails & Concurrency
- **Read-Only SQL Guardrails & Thread VFS CSV Persistence (`agent/guardrails.py`, `agent/tools/db_tools.py`)**:
  - AST/statement validation (`validate_read_only_sql`) blocks non-`SELECT` / destructive SQL and multi-statement injection.
  - Every query runs on a short-lived `duckdb.connect(..., read_only=True)` connection, capping rows at `max_sql_rows=200`.
  - `run_sql` writes a CSV copy (`/results/sql_<id>.csv`) into DeepAgents' thread virtual filesystem (`StateBackend` `files` state channel) while still returning the JSON result + `csv_path` to the caller. Because `SubAgentMiddleware` merges changed `files` keys back into parent orchestrator state (`SqliteSaver`), CSV outputs persist for the entire thread conversation and flow automatically into subsequent subagent invocations (`plotter`).
- **AST-Sandboxed Plotting (`agent/tools/plot_tools.py`)**:
  - `validate_plotly_code` permits only `plotly`, `plotly.express`, `plotly.graph_objects`, `plotly.subplots`, `pandas`, `math`, `statistics`, and `json`; blocks OS/file/dunder primitives (`open`, `os`, `sys`, `subprocess`, `__*__`).
  - `create_plotly_chart` reads the thread's `StateBackend` virtual filesystem, exposes `read_csv(path)` and `VFS_FILES`, and automatically pre-loads `df` (`pandas.DataFrame`) when `csv_path` is passed.
  - Enforces opaque dark styling (`paper_bgcolor="#0b0f19"`, `plot_bgcolor="#111827"`, `#e2e8f0` labels, dark HTML `<body>` style) and saves standalone HTML artifacts to `traces/plots/plot_<id>.html` referencing locally served `/api/assets/plotly.min.js`.
- **Parallel Tool Execution Limits**:
  - `ToolNode._func` in `langgraph/prebuilt/tool_node.py` runs sync tool batches using `get_executor_for_config(config)` -> `ContextThreadPoolExecutor(max_workers=config.get("max_concurrency"))`.
  - When `max_concurrency` is unset (`None`), Python's `ThreadPoolExecutor` defaults to `min(32, (os.cpu_count() or 1) + 4)` worker threads per turn (`16` concurrent tool calls on a 12-CPU Windows host; capped by the LLM's single-turn tool-call output / `max_tokens=4096`).

### 2.4 Persistence, Tracing & Logging (`agent/persistence.py`, `agent/events.py`)
- **Typed Event Stream (`RunEvent` in `agent/events.py`)**:
  `run_started`, `plan_updated`, `reasoning`, `subagent_started`, `subagent_finished`, `tool_call_started`, `tool_call_finished`, `sql_executed`, `plot_generated`, `critic_verdict`, `clarification_requested`, `clarification_answered`, `answer_chunk`, `run_finished`, `error`.
- **Concurrency-Safe Actor Attribution (`_resolve_owner` in `agent/orchestrator.py`)**:
  Maintains thread-local / call-scoped tracking via `ns` subgraph IDs and `subagent_instance` labels (`sql_writer #1`, `sql_writer #2`, `critic #1`, `plotter #1`) so concurrent subagent instances and parallel tool calls never collapse to generic `actor="tools"`.
- **Local Persistence & Checkpoint Truncation (`agent/persistence.py`, `api/main.py`)**:
  - `data/checkpoints.db`: LangGraph thread checkpoints (`SqliteSaver`, WAL mode) for resuming interrupted clarifications and multi-turn conversations.
  - `get_checkpoint_snapshot_info`, `truncate_sqlite_checkpoints`, and `truncate_conversation_to_run` (`POST /api/threads/{thread_id}/restore`) prune checkpoints/writes strictly after a selected `run_id` while preserving the `DeltaChannel` ancestor chain (`_DeltaSnapshot`), enabling safe conversation rewind without breaking message replay. `POST /api/history/clear` clears stored threads, checkpoints, writes, traces, and logs.
  - `data/memory_store.db`: `SqliteStore` backing `/memories/preferences.md` via `CompositeBackend`.
  - `data/conversations.db`: Conversation thread index (`thread_id`, `title`, `model`, `run_ids_json`, `run_checkpoints_json`, `status`, timestamps).
  - `traces/<run_id>.jsonl`, `traces/tables/<run_id>_<n>.json`, `traces/plots/plot_<id>.html`, `logs/<run_id>.log`.

### 2.5 Langfuse v5 Observability & Evaluation (`agent/observability.py`, `evals/`)
- **Tracing (`agent/observability.py`)**:
  - Activates automatically when `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are configured (`.env.example`).
  - `build_langfuse_run_config` attaches Langfuse's `CallbackHandler` plus `langfuse_session_id`, `langfuse_user_id`, and `langfuse_tags` to `agent.stream(..., config=stream_config)`.
  - `finalize_langfuse_trace` emits trace-level scores (`sql_count`, `interrupted`, `latency_seconds`), returns `langfuse_trace_id` / `langfuse_trace_url` in `run_finished`, and flushes spans.
  - `GET /api/langfuse/status` exposes readiness and optional auth verification.
- **Golden Dataset & 100-Question Benchmark (`evals/golden_dataset.py`, `evals/gold_queries.py`, `questions.jsonl`, `docs/BENCHMARK_QUESTIONS.md`)**:
  - `evals/golden_dataset.py` loads all **100 benchmark cases** from `questions.jsonl` (`40 Tier A, 25 Tier B, 15 Tier C, 20 Tier D`; `50 dev / 50 test`) and merges verified `gold_sql` from `evals/gold_queries.py` for Tiers A & B (`olist-001`..`olist-065`), synced to Langfuse dataset `olist-agent-eval-v1`.
- **Evaluators, Calibration & Runner (`evals/evaluators.py`, `evals/calibration.py`, `evals/trajectory_evals.py`, `evals/retrieval_evals.py`, `evals/run_langfuse_eval.py`)**:
  - Evaluators returning Langfuse `Evaluation` objects: `sql_execution_match` (DuckDB gold SQL comparison with timestamp/percent normalization, extra-column subset matching, and Tier B multi-part query pooling), `semantic_layer_compliance` (`sqlglot` DuckDB AST checks), `guardrail_read_only_check`, `tier_d_behavior_check`, `trajectory_efficiency`, `llm_judge_evaluator`, `verifier_judge_evaluator` (SQL-backed factual claim verifier), and `aggregate_run_evaluator`.
  - `run_langfuse_eval.py` supports `fast` (default), `balanced`, and `thorough` presets (all with `enable_semantic_layer=True`, `enable_memory=False`), `--split dev|test|all`, `--case-id`, and `--local-only`.
- **Live Evaluation Playground (`api/main.py`, `playground/components/evals-panel.tsx`) & CI (`.github/workflows/ci.yml`)**:
  - `GET /api/evals/cases` & `POST /api/evals/run/stream` power the interactive `/evals` playground: filter all 100 cases, trigger live runs, compare Gold vs. Agent SQL tables, stream compact LLM & Verifier Judge activity, and open any run's `thread_id` in the Chat tab.

### 2.6 Frontend Playground (`playground/`)
- **Framework**: Next.js 16.5 (Turbopack) + React 19 + Tailwind CSS + shadcn/ui `Sidebar` (`AppSidebar` with `collapsible="icon"`, `SidebarProvider`, `SidebarInset`, `SidebarTrigger`, `SidebarRail`, `Ctrl+B`) + AI Elements.
- **Refactored Modular Structure (`playground/` — old v1 archived in `archive/playground-v1/`)**:
  - `components/workspace-client.tsx`: Main workspace orchestrating chat streaming (`lib/backend.ts`), checkpoint restore (`restoreThreadCheckpoint`), history clearing, trace replay, and tab switching.
  - `components/app-sidebar.tsx` & `components/command-palette.tsx`: Collapsible icon-rail navigation, ablation switches, saved SQLite conversations, trace list, and `cmdk` command palette.
  - `components/data-explorer.tsx`, `components/evals-panel.tsx`, `components/traces-panel.tsx`: Data table browser, evals/ablation showcase + `/api/tests/smoke` runner, and trace/thread replay panel.
  - `lib/sandbox-runner.ts` & `lib/showcase-data.ts`: Client utilities and fallback/showcase data for offline/demo rendering.
  - Minimized-by-default Chain of Thought & subagent dropdowns with live status pills, persistent clarification ask/reply cards, and compact click-to-enlarge dark **PlotlyChartCard** iframe viewer.

---

## 3. Session Work Summary

1. **Observability & Logging (`logs/` + Traces + UI Viewer)**:
   - Added full human-readable run logging (`logs/<run_id>.log`) alongside `traces/<run_id>.jsonl` and `traces/tables/*.json`, plus FastAPI endpoints (`/api/logs/{run_id}`, `/api/traces/{run_id}`, `/api/tables/artifact/{table_file}`) and the interactive File Tree + Terminal inspector.
2. **Dark Theme, Typography & shadcn AI Elements UI**:
   - Upgraded the frontend to dark mode with modern typography and AI Elements primitives (`MessageScroller`, `Message`, `Bubble`, `Questionnaire`, `Trace`, `ContextMeter`, `ModelSelector`, `SuggestionBar`), custom dark scrollbars, stop-run cancellation (`AbortController`), and dynamic custom clarification input.
3. **Persistent Local Conversations & Native Parallelism**:
   - Replaced in-memory-only checkpointing with SQLite persistence (`checkpoints.db`, `memory_store.db`, `conversations.db`) and `/api/threads` resume support.
   - Enabled `parallel_tool_calls=True` and parallel subagent delegation (`task(...)`), verified with concurrent multi-instance actor attribution (`sql_writer #1`, `sql_writer #2`, `critic #1`) with zero `actor="tools"` leakage.
4. **Dataset-Agnostic Subagents & Streamlined Topology**:
   - Removed dataset-hardcoded rules from base prompts so domain conventions come exclusively from toggleable `semantic_layer/metrics.yaml`.
   - Removed redundant schema-linker / analyst indirection in favor of orchestrator-direct parallel `describe_schema`/`profile_column`, `sql_writer`, optional `critic`, and sandboxed `plotter`.
5. **Interactive Plotting (`plotter` + `create_plotly_chart`)**:
   - Added AST-sandboxed Plotly chart generation, local `/api/assets/plotly.min.js` hosting, inline `PlotlyChartCard`, and a chart-generating suggested prompt.
6. **Clean UX & Persistent Clarifications**:
   - Added live OpenRouter `context_length` to `ContextMeter`, removed hardcoded plan fallbacks, added live status pills to minimized Chain of Thought, persisted clarification ask/reply events end-to-end, set **Balanced** as the default mode, removed toggles for always-on Clarification & SQLite Memory, minimized Chain of Thought and subagent dropdowns by default, eliminated duplicate `run_sql` clutter and nested grid boxes, strengthened `critic` parallel tool batching, and replaced the manual left pane with shadcn `Sidebar` (`collapsible="icon"`).
7. **Thread-Persistent CSV Artifacts & Dark Plotly Fix**:
   - Modified `run_sql` to write CSV copies into DeepAgents' thread `StateBackend` (`/results/sql_<id>.csv`), enhanced `create_plotly_chart` with `csv_path` auto-loading (`df`) and `read_csv()`, updated orchestrator/plotter prompts to eliminate redundant back-and-forth turns, fixed the transparent-paper white-background Plotly contrast bug with opaque `#0b0f19` dark styling, and made charts compact click-to-enlarge cards.
8. **Langfuse v5 Integration, 100-Question Benchmark, Checkpoint Truncation & Frontend v2 (`666fc5a`)**:
   - Integrated Langfuse v5 tracing (`agent/observability.py`) and dataset/experiment evaluation (`evals/evaluators.py`, `evals/golden_dataset.py`, `evals/run_langfuse_eval.py`, `tests/test_langfuse_integration.py`).
   - Added SQLite `DeltaChannel`-safe checkpoint truncation (`truncate_sqlite_checkpoints`, `truncate_conversation_to_run`) + `/api/threads/{thread_id}/restore` and `/api/history/clear`.
   - Generated the 100-question tiered benchmark (`questions.jsonl`, `docs/BENCHMARK_QUESTIONS.md`).
   - Replaced `playground/` with the refactored shadcn/ui + AI Elements architecture (archiving v1 to `archive/playground-v1/`).

---

## 4. Verification Status

- Full Python test suite: `.\venv\Scripts\pytest.exe -v` (**15 passed**: 9 in `tests/test_smoke.py`, plus 6 in `tests/test_langfuse_integration.py`).
- Frontend production build: `cd playground; npm run build` (TypeScript + Next.js 16.5.0 Turbopack static prerender passed across `/`, `/chat`, `/data`, `/evals`, `/traces`).

---

## 3. Key Design Decisions & Implementation Details

- **Selective Schema Attachment (`agent/middleware.py`)**:
  - `SemanticContextMiddleware` loads `semantic_layer/metrics.yaml` into `OlistAgentState` for the orchestrator only.
  - `SchemaAttachmentMiddleware` parses `[TABLES: t1, t2, ...]` from `task` tool calls, queries DuckDB schema for only those tables, injects them into `attached_schemas` state, and emits `schema_attached` events.
  - `SubagentSchemaMiddleware` (`wrap_model_call`) injects `attached_schemas` into the subagent's system prompt so `sql_writer` and `critic` avoid exploratory `SELECT *` queries.
- **Named `run_sql` Tables & Thought vs. Result Separation (`agent/tools/db_tools.py`, `agent/orchestrator.py`)**:
  - `run_sql(sql, table_name="query_result")` slugifies `table_name` and writes `/results/<table_name>_<id>.csv` into `StateBackend` (persisted in SQLite `checkpoints.db`) plus `tables/<run_id>_<idx>.json` on disk.
  - All `sql_executed` tables default to **Thought Tables** inside `ChainOfThought`. `sql_writer` ends its response with `[RESULT_TABLES: name1, name2]` (or `none`), which `stream_agent` parses, strips from display output, and emits as `result_tables_selected` before the orchestrator writes its final answer.
- **Result Table Cards & Inline `[[table:<name>]]` References (`playground/components/ai-elements/`)**:
  - Promoted Result Tables render as compact square cards above `MarkdownAnswer`; clicking opens a wide `Sheet` (`w-[85vw] sm:max-w-4xl`) with an **Expand/Shrink** toggle (`w-[96vw]`) and **Download CSV** button (`pr-10` header padding prevents overlap with the close `X` button).
  - `MarkdownAnswer` parses `[[table:<name>]]` (safe with `react-markdown` without `rehype-raw`) into clickable pills that scroll to and highlight Result Tables, or auto-open `ChainOfThought` and scroll to `#thought-table-<name>` for Thought Tables.
- **Live Top-Level Execution Plan (`plan-queue.tsx`, `message-turn.tsx`)**:
  - `PlanQueue` is promoted out of `ChainOfThought` to the top of `MessageTurn`, rendering `write_todos` / `plan_updated` events as a compact (`max-w-lg`) coding-agent checklist with `pending` (circle), `in_progress` (blue spinner), and `completed` (emerald check) states.
- **Conditional One-Shot SQL & Clarification Enforcement**:
  - When `enable_semantic_layer=True`, `sql_writer` and `critic` receive **One-Shot SQL Mode** instructions.
  - `_build_orchestrator_prompt` forbids plain-text clarification questions and requires calling `ask_clarification(question, options)` when `enable_clarification=True`.
- **UI Scrollbar Hygiene (`playground/app/globals.css`)**:
  - `html, body { height: 100%; overflow: hidden; }` prevents an outer global scrollbar so only internal panes (chat, sidebar, sheets) scroll with custom thin scrollbars.

---

## 3. End-to-End Request & Table Lifecycle (Mermaid)

```mermaid
flowchart TD
    U["User Query / Clarification Reply"] --> FE["Next.js 16.5 Playground (SSE)"]
    FE --> API["FastAPI Server (/api/chat/stream)"]
    API --> ORC["DeepAgents Orchestrator (write_todos, describe_schema, ask_clarification)"]

    ORC -- "task(subagent_type='sql_writer', '[TABLES: t1, t2]') " --> SA_MID["SchemaAttachmentMiddleware -> SubagentSchemaMiddleware"]
    SA_MID -- "Emits schema_attached" --> SQL["sql_writer (run_sql(sql, table_name), explain_sql)"]
    SQL -- "Writes CSV to StateBackend" --> VFS["/results/<table_name>_<id>.csv (SqliteSaver)"]
    SQL -- "Returns [RESULT_TABLES: ...]" --> PARSE["stream_agent parses & strips tag -> emits result_tables_selected"]

    PARSE --> ORC
    ORC -- "task(subagent_type='plotter', csv_path)" --> PLOT["plotter (reads VFS CSV via pd.read_csv)"]
    PLOT --> HTML["Plotly HTML Artifact"]

    ORC -- "Synthesizes answer with [[table:<name>]]" --> FE_OUT["MessageTurn: PlanQueue + Result Table Cards + MarkdownAnswer"]
```

```mermaid
sequenceDiagram
    participant User
    participant UI as Next.js UI
    participant Orc as Orchestrator
    participant SW as sql_writer
    participant VFS as StateBackend (SqliteSaver)

    User->>UI: Multi-step analytical query
    UI->>Orc: POST /api/chat/stream
    Orc->>UI: plan_updated (pending / in_progress)
    Orc->>SW: task("[TABLES: orders, customers] ...")
    Note over SW: SubagentSchemaMiddleware injects attached_schemas
    SW->>VFS: run_sql(sql, table_name="top5_states") -> /results/top5_states_xxxx.csv
    SW-->>Orc: Summary + [RESULT_TABLES: top5_states]
    Orc->>UI: result_tables_selected(["top5_states"])
    Orc->>UI: plan_updated (completed)
    Orc->>UI: answer_chunk ("As shown in [[table:top5_states]]...")
    User->>UI: Clicks Result Table card or [[table:top5_states]]
    UI->>UI: Opens wide Sheet (Expandable + Download CSV) or scrolls & highlights
```

---

## 4. Nitty-Gritty Design Decisions & Implementation Details

- **Selective Schema Attachment (`agent/middleware.py`)**:
  - `OlistAgentState` extends DeepAgents state with `semantic_context` and `attached_schemas`.
  - `SemanticContextMiddleware` loads `semantic_layer/metrics.yaml` into state once; `SchemaAttachmentMiddleware` intercepts `task(...)` calls, parses `[TABLES: t1, t2]` from `description`, populates `attached_schemas`, and emits `schema_attached`.
  - `SubagentSchemaMiddleware` injects `attached_schemas` into the subagent's system prompt via `wrap_model_call` so `sql_writer` and `critic` write **one-shot SQL** without exploratory `SELECT *` queries.
- **Thought vs. Result Table Separation (`agent/tools/db_tools.py`, `agent/orchestrator.py`)**:
  - Every `run_sql(sql, table_name=...)` call slugifies `table_name`, writes `/results/<table_name>_<id>.csv` to `StateBackend`, and saves `tables/<run_id>_<idx>.json` on disk.
  - By default, all `run_sql` tables are **Thought Tables** inside `ChainOfThought` (collapsed by default, with a CSV download button).
  - `sql_writer` ends its response with `[RESULT_TABLES: name1, name2]` (or `none`). `stream_agent` parses and strips the tag before forwarding to the orchestrator, emitting `result_tables_selected` so the frontend renders compact square **Result Table cards** above the answer. Clicking a card opens an expandable `Sheet` (`85vw` → `96vw`) with **Download CSV**.
  - Inline `[[table:<name>]]` pills in `MarkdownAnswer` scroll & highlight Result Tables directly, or auto-open `ChainOfThought` and scroll & highlight Thought Tables.
- **Live Execution Plan (`PlanQueue`)**:
  - `TodoListMiddleware` (`write_todos`) emits `plan_updated` events. `MessageTurn` extracts the latest `todos` and renders `PlanQueue` above `ChainOfThought` with `pending` (circle), `in_progress` (blue spinner), and `completed` (emerald check) states.
- **Clarification Interrupts & Checkpoint Safety**:
  - `ask_clarification(question, options)` pauses the graph via LangGraph `interrupt()` and resumes via `Command(resume=...)` on the exact SQLite checkpoint.
  - `truncate_sqlite_checkpoints` safely prunes history while preserving `DeltaChannel` state and `StateBackend` VFS files.

---

## 5. Deep Dive: Selective Table Schema Propagation (`Orchestrator → Subagent`)

To prevent subagents (`sql_writer`, `critic`) from wasting tool calls on exploratory `SELECT *` or `information_schema` queries—while keeping the orchestrator's `task(...)` description clean—the system propagates **only the relevant table schemas** through a 4-stage LangGraph middleware pipeline (`agent/middleware.py`):

```mermaid
sequenceDiagram
    participant Orc as Orchestrator
    participant SCM as SemanticContextMiddleware
    participant SAM as SchemaAttachmentMiddleware
    participant SSM as SubagentSchemaMiddleware
    participant Sub as sql_writer / critic

    SCM->>Orc: before_agent(): loads full semantic_context into OlistAgentState
    Orc->>SAM: task(subagent_type="sql_writer", description="[TABLES: orders, customers]\n...")
    SAM->>SAM: Parses [TABLES: orders, customers], slices semantic_context -> attached_schemas
    SAM-->>Orc: Emits schema_attached event (traces, logs, Langfuse)
    SAM->>SSM: Forwards state with attached_schemas
    SSM->>Sub: wrap_model_call(): injects attached_schemas into subagent system_prompt
    Sub->>Sub: Executes one-shot SQL without exploratory SELECT *
```

### Stage-by-Stage Breakdown
1. **State Schema (`OlistAgentState` in `agent/middleware.py`):**
   - Extends `AgentState` with `semantic_context: dict[str, Any]` and `attached_schemas: dict[str, Any]`.
2. **Pre-Run Loading (`SemanticContextMiddleware.before_agent`):**
   - Runs once before the orchestrator's first model call, loading `semantic_layer/metrics.yaml` and DuckDB table/column metadata into `state["semantic_context"]`.
3. **Interception & Slicing (`SchemaAttachmentMiddleware.wrap_tool_call`):**
   - Intercepts `task(...)` calls targeting `sql_writer` or `critic`.
   - Parses the `[TABLES: t1, t2, ...]` header from `description`, extracts only those tables from `state["semantic_context"]`, populates `attached_schemas`, and emits a `schema_attached` `RunEvent` so Langfuse and the UI Chain of Thought record exactly which tables were attached.
4. **Prompt Injection (`SubagentSchemaMiddleware.wrap_model_call`):**
   - Attached to `sql_writer` and `critic`. On every model call inside the subagent, it reads `state["attached_schemas"]` and appends the exact column types, join keys, and semantic rules to the subagent's system message—keeping the `task` description concise and enabling **One-Shot SQL Mode**.
