# Olist Analytics Agent (`agent-v1`): Final Architecture & Session Changelog

> Verified against the current codebase (`agent/`, `api/`, `playground/`, `semantic_layer/`, and `tests/`).

---

## 1. Final System Architecture

The system is a full-stack text-to-SQL and visual analytics agent built with **DeepAgents (`create_deep_agent`)** over **LangGraph / LangChain**, served via **FastAPI SSE** (`api/main.py` on port `8000`) and consumed by a **Next.js 16 + shadcn AI Elements** playground (`playground/` on port `3000`).

```
User Query / Clarification Reply
        │
        ▼
Next.js Playground (`playground/app/page.tsx`)
  • Model Selector + ContextMeter (live OpenRouter context_length + token_usage)
  • Effort Selector: Balanced (Default) / Thorough (With Critic) / Fast (Minimal Prompt)
  • Borderless Trace Timeline (Reasoning, CoT, SQL, Clarifications) + Markdown + Plotly Iframe
        │  POST /api/chat/stream (SSE)
        ▼
FastAPI Server (`api/main.py`)
  • Caches compiled agent bundles keyed by (model, ablation flags) for interrupt/resume
  • Serves DuckDB metadata, traces, raw run logs, SQL table artifacts, and Plotly HTML/JS
        │
        ▼
DeepAgents Orchestrator (`agent/orchestrator.py`)
  • Model: ChatOpenAI pointed at OpenRouter (`parallel_tool_calls=True`)
  • Direct Tools: `describe_schema`, `profile_column`, `ask_clarification` (LangGraph `interrupt()`)
  • Native Middleware: `TodoListMiddleware` (`write_todos`), `FilesystemMiddleware` (`/memories/`), `SubAgentMiddleware` (`task`)
  • Checkpointer: `SqliteSaver` (`data/checkpoints.db`, WAL)
  • Cross-thread Memory: `CompositeBackend` (`/memories/` -> `SqliteStore` in `data/memory_store.db`, namespaced by `user_id`)
  • Conversation Index: `data/conversations.db` (`conversations` table)
        │
        ├── task(subagent_type="sql_writer") ──► Read-only DuckDB (`run_sql`, `explain_sql`)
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
- **Local Persistence**:
  - `data/checkpoints.db`: LangGraph thread checkpoints (`SqliteSaver`, WAL mode) for resuming interrupted clarifications and multi-turn conversations.
  - `data/memory_store.db`: `SqliteStore` backing `/memories/preferences.md` via `CompositeBackend`.
  - `data/conversations.db`: Conversation thread index (`thread_id`, `title`, `model`, `run_ids_json`, `status`, timestamps).
  - `traces/<run_id>.jsonl`, `traces/tables/<run_id>_<n>.json`, `traces/plots/plot_<id>.html`, `logs/<run_id>.log`.

### 2.5 Frontend Playground (`playground/`)
- **Framework**: Next.js 16.5 (Turbopack) + Tailwind CSS + shadcn/ui `Sidebar` (`AppSidebar` with `collapsible="icon"`, `SidebarProvider`, `SidebarInset`, `SidebarTrigger`, `SidebarRail`, `Ctrl+B`) + shadcn/ui AI Elements (`MessageScroller`, `Message`, `Bubble`, `Trace`, `Questionnaire`, `InputGroup`, `Select`, `Switch`, `Collapsible`).
- **Key Features Implemented**:
  - Collapsible icon-rail `AppSidebar` (`app-sidebar.tsx`) housing workspace navigation, ablation switches, saved SQLite conversations, and trace replay.
  - Live **ContextMeter** powered by OpenRouter's live `context_length` (`/api/models`) and real `token_usage` metadata from runs.
  - **Borderless, Minimized-by-Default Trace Timeline** (`subagent-step.tsx`):
    - Both Chain of Thought and all nested subagent dropdowns start minimized by default.
    - Minimized Chain of Thought header continuously displays live active status (`Running <caller>: <tool>`, `Running <subagent>...`, `Thinking (orchestrator)...`, or `Awaiting clarification`).
    - Deduplicates `run_sql` tool rows once paired with `sql_executed` and renders each query as a 1-line collapsed dropdown.
    - Persists `clarification_requested` (**Clarification Asked**) and `clarification_answered` (**Clarification Recorded**) across live resume turns and reloaded SQLite threads.
    - Collapses CoT entries exceeding 100 chars and strips outer borders/grid boxes from Reasoning, CoT, Plan, Answer (`Bubble variant="ghost"`), File Tree, and Terminal logs.
  - Compact click-to-enlarge **PlotlyChartCard** iframe viewer (`max-w-md` x `250px` expanding to full chat width x `min(68vh, 640px)`) with dark `#0b0f19` canvas and HTML download, plus a chart-triggering suggested query in `SuggestionBar`.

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

---

## 4. Verification Status

- Backend unit & smoke suite: `.\venv\Scripts\pytest.exe tests\test_smoke.py -v` (8 test cases covering read-only SQL guardrails, DuckDB execution, agent compilation, dataset-agnostic prompts when semantic layer is disabled, Plotly AST guardrails + HTML rendering, concurrent subagent tool attribution, clarification resume event emission, and thread-persistent VFS CSV passing to `plotter`).
- Frontend production build: `cd playground; npm run build` (TypeScript + Next.js static prerender).
