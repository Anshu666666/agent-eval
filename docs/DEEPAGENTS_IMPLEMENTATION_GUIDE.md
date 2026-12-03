# DeepAgents Implementation Guide: Olist Analytics Agent (`agent-v1`)

> **Source of truth:** Verified against the official LangChain / DeepAgents Python documentation (`/oss/python/deepagents/*`) and `PROJECT_CONTEXT.md`.
> **Purpose:** Complete, mistake-free reference for building the Olist Business Analytics / Text-to-SQL Agent (`agent-v1`) using `deepagents` (LangGraph/LangChain), including orchestrator, 4 specialized subagents, semantic layer, clarification loop, guardrails, user-scoped persistent memory, and typed SSE event streaming.

---

## 1. Installation & Prerequisites

Install `deepagents` (which builds on LangGraph and LangChain):

```bash
pip install deepagents
# or with uv:
uv add deepagents
```

**Model requirement:** Deep Agents require a model that supports **tool calling**. Pass either:
- A `provider:model` string (e.g., `"anthropic:claude-sonnet-5"`, `"google_genai:gemini-4-hydrogen"`, `"openai:gpt-6.1-sol"`), or
- A LangChain chat model instance (e.g., `init_chat_model(...)` or `ChatAnthropic(...)`).

**Tracing (LangSmith / OpenTelemetry):**
Set environment variables to log prompts, tool calls, subagent spans, tokens, and latency:
```bash
export LANGSMITH_TRACING="true"
export LANGSMITH_API_KEY="..."
```

---

## 2. `create_deep_agent` Core API

`create_deep_agent` is the entry point for the orchestrator. It automatically includes:
- **Task planning** (`TodoListMiddleware`)
- **Virtual filesystem** (`FilesystemMiddleware` backed by `StateBackend` by default)
- **Subagent delegation** (`SubAgentMiddleware` exposing the `task()` tool)
- **Prompt caching & message history repair** (`PatchToolCallsMiddleware`)

### Key Parameters Used in This Project

| Parameter | Type | Purpose in Olist Agent |
|---|---|---|
| `model` | `str \| BaseChatModel` | Main orchestrator model |
| `system_prompt` | `str \| SystemMessage` | Orchestrator instructions (planning, semantic layer rules, unanswerable detection, provenance) |
| `tools` | `Sequence[BaseTool \| Callable]` | Orchestrator-level tools (e.g., `ask_clarification` using `interrupt()`) |
| `subagents` | `Sequence[SubAgent \| CompiledSubAgent]` | The 4 specialized subagents: `schema_linker`, `sql_writer`, `critic`, `analyst` |
| `memory` | `list[str]` | Paths to persistent memory files (e.g., `["/memories/preferences.md"]`) |
| `skills` | `list[str]` | Optional on-demand skill directories (e.g., `["/skills/"]`) |
| `backend` | `Backend` | `CompositeBackend` routing `/memories/` to `StoreBackend` and default to `StateBackend` |
| `store` | `BaseStore` | `InMemoryStore()` (dev) or Postgres/platform store (prod) for cross-thread user-scoped memory |
| `checkpointer` | `BaseCheckpointSaver` | `MemorySaver()` (dev) or Postgres checkpointer (prod) — **REQUIRED** for `interrupt()` and `interrupt_on` |
| `interrupt_on` | `dict[str, bool \| InterruptOnConfig]` | Human-in-the-loop approval for risky/expensive operations |
| `middleware` | `Sequence[AgentMiddleware]` | Custom middleware (e.g., guardrail / budget / logging middleware) |
| `context_schema` | `type` | Per-run runtime context (e.g., `user_id`, config flags for ablations) |

---

## 3. Architecture: Orchestrator + 4 Subagents

In Deep Agents, synchronous subagents are defined as `SubAgent` dictionaries in `subagents=[...]`.
- **Context quarantine:** Each subagent runs in `"isolated"` mode (the default) so intermediate tool outputs (large schemas, raw SQL rows, profiling stats) do **not** bloat the main orchestrator's context window.
- **Note on `tools`:** When `tools` is specified on a `SubAgent` dict, it **overrides** the inherited tools from the main agent. Keep each subagent's tool list minimal.
- **Note on `general-purpose`:** Deep Agents automatically adds a `general-purpose` subagent unless you disable it via `GeneralPurposeSubagentProfile(enabled=False)` on the active harness profile.

### 3.1 `schema_linker`
- **Role:** Discovers relevant Olist tables/columns and profiles sample values (e.g., Portuguese category names, order statuses, timestamp columns).
- **Tools:** `[describe_schema, profile_column]`
- **Config flag:** `config.enable_schema_linker` (when `False`, omit from `subagents` or pass full schema in prompt for ablation).

### 3.2 `sql_writer`
- **Role:** Drafts and executes **read-only** SQL queries against Postgres/DuckDB, strictly applying `semantic_layer/metrics.yaml` definitions.
- **Tools:** `[run_sql, explain_sql]`
- **Guardrails:** Enforced at both DB level (read-only role, statement timeout, row limit) and tool/interrupt level.

### 3.3 `critic`
- **Role:** Sanity-checks SQL results against the user's question (row counts, nulls, join fan-out from multiple payments per order, plausibility).
- **Tools:** `[run_sql]` (optional, for verification queries) or pure reasoning over the returned table + SQL.
- **Config flag:** `config.enable_critic` (when `False`, omit from `subagents` for ablation).

### 3.4 `analyst`
- **Role:** Synthesizes the final explanation, attaches provenance (SQL used + tables touched), and generates charts.
- **Tools:** `[generate_chart]`

### Example Subagent Definition

```python
from deepagents import create_deep_agent

subagents = []

if config.enable_schema_linker:
    subagents.append({
        "name": "schema_linker",
        "description": (
            "Inspects database tables, columns, foreign keys, and sample values. "
            "Use this first when you need to know which tables/columns exist or what values they contain."
        ),
        "system_prompt": (
            "You are a schema-linking specialist for the Olist Brazilian E-Commerce database. "
            "Identify the exact tables and columns needed, and profile sample values (especially "
            "order_status, payment_type, and Portuguese product_category_name). Return a concise schema summary."
        ),
        "tools": [describe_schema, profile_column],
    })

subagents.append({
    "name": "sql_writer",
    "description": (
        "Writes and executes read-only SQL queries against the Olist database. "
        "Always applies semantic layer definitions from metrics.yaml."
    ),
    "system_prompt": (
        "You are a read-only SQL specialist. Write valid, read-only SELECT queries. "
        "Never use DML/DDL. Watch out for join fan-out when joining orders to order_payments. "
        "Return the exact SQL executed and the resulting rows."
    ),
    "tools": [run_sql, explain_sql],
})

if config.enable_critic:
    subagents.append({
        "name": "critic",
        "description": (
            "Validates SQL results against the original question for join fan-out, "
            "nulls, wrong date columns, or semantic layer violations."
        ),
        "system_prompt": (
            "You are a strict SQL result critic. Check for: (1) payment join fan-out double-counting, "
            "(2) canceled/unavailable orders included in revenue, (3) wrong timestamp column used, "
            "(4) unexpected nulls or 0-row results. Return PASS or FAIL with specific reasons."
        ),
        "tools": [run_sql],
    })

subagents.append({
    "name": "analyst",
    "description": "Writes the final business explanation with SQL provenance and generates charts.",
    "system_prompt": (
        "You are a business analyst. Explain the verified results clearly, cite the exact SQL "
        "and tables used (provenance), and generate a chart if helpful."
    ),
    "tools": [generate_chart],
})
```

---

## 4. Custom Tools (`tools.py`)

Deep Agents accepts plain Python functions or LangChain `@tool`-decorated functions. It infers the JSON schema from type annotations and docstrings.

```python
from langchain.tools import tool

@tool
def describe_schema(table_names: list[str] | None = None) -> str:
    """Return table schemas, column types, and foreign-key relationships.
    If table_names is None, returns a list of all tables and row counts."""
    ...

@tool
def profile_column(table: str, column: str, limit: int = 10) -> str:
    """Return distinct sample values, null count, and min/max for a column."""
    ...

@tool
def explain_sql(sql: str) -> str:
    """Run EXPLAIN on a read-only SELECT query to check estimated cost before execution."""
    ...

@tool
def run_sql(sql: str) -> str:
    """Execute a read-only SELECT query with row limit and timeout enforced."""
    ...
```

---

## 5. Clarification Loop & Guardrails (Human-in-the-Loop)

Deep Agents supports two complementary HITL mechanisms via LangGraph's `checkpointer` + `Command(resume=...)`:

### 5.1 Clarification Loop (`interrupt()` inside a tool)
For ambiguous questions (e.g., *"Which date column do you mean: purchase, approved, or delivered?"*), define a tool that calls LangGraph's `interrupt()`:

```python
from langchain.tools import tool
from langgraph.types import interrupt

@tool
def ask_clarification(question: str, options: list[str] | None = None) -> str:
    """Ask the user a clarifying question when the request is genuinely ambiguous.
    Do NOT call this if the answer is already inferable from context or metrics.yaml."""
    user_response = interrupt({
        "type": "clarification_request",
        "question": question,
        "options": options or [],
    })
    return f"User clarified: {user_response}"
```

When `ask_clarification` is called:
1. Execution pauses and emits `__interrupt__` in the stream.
2. The UI renders the **Questionnaire** component.
3. The backend resumes the same `thread_id` with:
   ```python
   agent.stream(Command(resume=user_answer), config=config, ...)
   ```

### 5.2 Guardrail Confirmation (`interrupt_on`)
For risky or expensive tool calls, configure `interrupt_on` on `create_deep_agent` (or on a specific `SubAgent`):

```python
from langgraph.checkpoint.memory import MemorySaver

checkpointer = MemorySaver()  # Use PostgresSaver in production

agent = create_deep_agent(
    model="anthropic:claude-sonnet-5",
    tools=[ask_clarification],
    subagents=subagents,
    checkpointer=checkpointer,  # REQUIRED for interrupt() and interrupt_on
    interrupt_on={
        "run_sql": False,       # Read-only DB role enforces safety
        # Example: require approval for a sensitive tool:
        # "expensive_query": {"allowed_decisions": ["approve", "reject"]},
    },
)
```

When an `interrupt_on` pause occurs, resume with:
```python
Command(resume={"decisions": [{"type": "approve"}]})
```

---

## 6. Persistent User-Scoped Memory (No Cross-User Leakage)

`PROJECT_CONTEXT.md` requires persistent memory of user corrections (e.g., *"when I say region I mean state"*) **without leaking across sessions/users**.

In Deep Agents, memory is filesystem-backed:
- `StateBackend()` stores ephemeral per-thread files.
- `StoreBackend(namespace=...)` stores persistent cross-thread files in a LangGraph `BaseStore`.
- `CompositeBackend` routes `/memories/` to `StoreBackend` and everything else to `StateBackend`.

```python
from deepagents import create_deep_agent
from deepagents.backends import CompositeBackend, StateBackend, StoreBackend
from langgraph.store.memory import InMemoryStore

store = InMemoryStore()  # Use PostgresStore in production

agent = create_deep_agent(
    model="anthropic:claude-sonnet-5",
    system_prompt="...",
    tools=[ask_clarification],
    subagents=subagents,
    memory=["/memories/preferences.md"],
    backend=CompositeBackend(
        default=StateBackend(),
        routes={
            "/memories/": StoreBackend(
                namespace=lambda rt: (rt.server_info.user.identity,),
            ),
        },
    ),
    store=store,
    checkpointer=checkpointer,
)
```

- **Isolation:** Because the namespace is `(user_id,)`, User A's `/memories/preferences.md` is completely isolated from User B's.
- **How it works:** At startup, the agent reads `/memories/preferences.md` into context. When the user gives a correction, the agent uses its built-in `edit_file` tool to update `/memories/preferences.md`, which persists in `store` across threads for that user.

---

## 7. Streaming Typed Run Events (FastAPI SSE + Playground UI)

`PROJECT_CONTEXT.md` requires a **single typed run-event schema** emitted by FastAPI over SSE, consumed by live UI, replay mode, Langfuse, and evals.

Deep Agents provides two streaming APIs:

### Option A: `agent.stream(..., stream_mode=["updates", "messages"], subgraphs=True, version="v2")`
Best for mapping LangGraph node/subgraph updates directly to your custom typed SSE events (`run_started`, `subagent_started`, `tool_call_started`, `sql_executed`, `critic_verdict`, `clarification_requested`, `answer_chunk`, `run_finished`):

```python
for chunk in agent.stream(
    {"messages": [{"role": "user", "content": user_question}]},
    config={"configurable": {"thread_id": thread_id}},
    stream_mode=["updates", "messages"],
    subgraphs=True,
    version="v2",
):
    if chunk["type"] == "updates":
        ns = chunk["ns"]        # () for main orchestrator, non-empty tuple for subagents
        data = chunk["data"]    # Node updates, including __interrupt__ if paused
        # Map to your typed RunEvent and yield as SSE
    elif chunk["type"] == "messages":
        # Token-level streaming for answer_chunk
        pass
```

### Option B: `agent.astream_events(..., version="v3")`
Deep Agents also provides `stream.subagents` projection:
- `stream.messages` (coordinator messages)
- `stream.tool_calls` (coordinator tool calls)
- `stream.subagents` -> each `subagent` has `.name`, `.status` (`started`, `completed`, `failed`, `interrupted`), `.messages`, `.tool_calls`, `.output`.

---

## 8. Checklist for `agent-v1` Freeze

1. [ ] All 4 subagents (`schema_linker`, `sql_writer`, `critic`, `analyst`) defined with clear `description` and `system_prompt`.
2. [ ] Config flags (`enable_critic`, `enable_semantic_layer`, `enable_schema_linker`, `enable_clarification`) wired to toggle components cleanly for ablations.
3. [ ] `checkpointer` attached for `ask_clarification` (`interrupt()`) and `interrupt_on`.
4. [ ] `CompositeBackend` + `StoreBackend` scoped by `(user_id,)` for `/memories/preferences.md`.
5. [ ] Read-only DB role + statement timeout + row limit enforced at DB level.
6. [ ] `agent.stream(..., subgraphs=True, version="v2")` mapped to the single typed `RunEvent` schema.
7. [ ] Tag `agent-v1` in git before starting Day 1 error analysis.
