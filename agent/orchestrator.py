"""Olist Analytics Agent (agent-v1) orchestrator built with DeepAgents.

Includes:
- Config-gated orchestrator + 4 specialized subagents (schema_linker, sql_writer, critic, analyst)
- Semantic layer injection from semantic_layer/metrics.yaml
- Clarification loop via LangGraph interrupt()
- User-scoped persistent memory via CompositeBackend + StoreBackend
- Full typed RunEvent tracing to traces/<run_id>.jsonl
"""

from __future__ import annotations

import json
import time
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from deepagents import create_deep_agent
from deepagents.backends import CompositeBackend, FilesystemBackend, StateBackend, StoreBackend
from deepagents.backends.utils import create_file_data
from deepagents.profiles.harness.harness_profiles import (
    GeneralPurposeSubagentProfile,
    HarnessProfile,
    _register_harness_profile_impl,
)
from langchain.agents.middleware import TodoListMiddleware
from langchain.tools import tool
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.store.base import BaseStore
from langgraph.types import Command, interrupt

from agent.config import AgentConfig, RunContext, build_chat_model
from agent.events import RunEvent, TraceRecorder
from agent.middleware import (
    OlistAgentState,
    SchemaAttachmentMiddleware,
    SemanticContextMiddleware,
    parse_requested_tables,
)
from agent.observability import build_langfuse_run_config, finalize_langfuse_trace
from agent.persistence import (
    get_checkpoint_snapshot_info,
    get_checkpointer,
    get_memory_store,
    record_conversation_run,
)
from agent.subagents import (
    build_critic_subagent,
    build_plotter_subagent,
    build_sql_writer_subagent,
    parse_critic_verdict,
)
from agent.tools.db_tools import make_db_tools
from agent.tools.plot_tools import make_plot_tools


@dataclass
class RunResult:
    """Structured summary returned after running the agent."""

    run_id: str
    thread_id: str
    question: str
    answer: str
    sql_queries: list[dict[str, Any]] = field(default_factory=list)
    interrupted: bool = False
    interrupt_payload: Any = None
    trace_path: str = ""
    elapsed_ms: float = 0.0
    status: str = "done"
    warnings: list[dict[str, Any]] = field(default_factory=list)


def _load_semantic_layer_text(config: AgentConfig) -> str:
    if not config.enable_semantic_layer:
        return ""
    if not config.metrics_path.exists():
        raise FileNotFoundError(f"Semantic layer missing at {config.metrics_path}")
    return config.metrics_path.read_text(encoding="utf-8")


def _register_olist_profile(model_name: str) -> None:
    """Disable general-purpose subagent and filesystem discovery tools for Olist models."""
    profile = HarnessProfile(
        excluded_tools=frozenset({"ls", "glob", "grep", "delete", "execute"}),
        general_purpose_subagent=GeneralPurposeSubagentProfile(enabled=False),
    )
    for key in (f"openai:{model_name}", model_name):
        _register_harness_profile_impl(key, profile)


def _build_orchestrator_prompt(config: AgentConfig, semantic_text: str) -> str:
    parts = [
        "You are a DuckDB Data Analytics Orchestrator.",
        "Your job is to answer analytical questions accurately using the connected DuckDB database.",
        "",
        "## Conversational & Tool-Use Discipline (CRITICAL)",
        "- **Greetings / small talk / capability questions** (e.g. 'Hi', 'Hello', 'Hey', 'What can you do?'): respond directly and politely in 1–3 concise Markdown sentences explaining what tables and questions you can analyze. Do NOT call any tools or subagents for greetings.",
        "- **Direct Schema Inspection (Parallel Tools):** You have `describe_schema` and `profile_column` directly! Omit `table_names` (do NOT pass the string `'None'`) to list all tables, or pass a JSON list like `[\"orders\", \"order_items\"]`. Call `describe_schema` and any independent `profile_column` calls **in parallel in a single turn**.",
        "- **How to delegate to subagents:** You MUST use the `task` tool and pass `subagent_type`! Available `subagent_type` values:",
        "  - `task(subagent_type=\"sql_writer\", description=\"[TABLES: table1, table2]\\n...\")`",
        *(["  - `task(subagent_type=\"critic\", description=\"[TABLES: table1, table2]\\n...\")`"] if config.enable_critic else []),
        "  - `task(subagent_type=\"plotter\", description=\"...\")`",
        "  NEVER call `sql_writer`, `critic`, or `plotter` directly as a tool name—always call `task` with `subagent_type`.",
        "- **Selective Schema Attachment (CRITICAL):** Whenever you call `task` for `sql_writer` or `critic`, ALWAYS start `description` with the exact directive `[TABLES: t1, t2, ...]` (include the literal `TABLES:` prefix) listing ONLY the tables needed for that question. The system attaches those exact DuckDB table schemas automatically so it does NOT need exploratory `SELECT *` queries.",
        "- **Delegate goals, NOT SQL recipes (CRITICAL):** In `task(subagent_type=\"sql_writer\", description=...)`, state ONLY `[TABLES: ...]`, the business question, requested metrics, and any explicit user filters. Do **NOT** write `'Join table_a to table_b'`, `WHERE` predicates, or `AVG(CASE WHEN ...)` expressions — let `sql_writer` independently design grain-safe CTEs and per-metric filters from the attached schemas and semantic layer.",
        "- **Parallel subagents:** When a question has independent sub-tasks (e.g., comparing two unrelated metrics or dimensions), launch multiple `task(...)` calls in a SINGLE message to run them in parallel. Keep dependent steps (`sql_writer` -> `critic` -> `plotter` -> final synthesis) sequential.",
        "- **Task planning (`write_todos`):** Only call `write_todos` when the work requires **different subagent types** (e.g., `sql_writer` -> `critic` -> `plotter`) or **parallelizable independent sub-tasks** (multiple parallel `sql_writer` instances). Do NOT split sequential SQL queries into separate plan steps if a single `sql_writer` call can run them. NEVER call `write_todos` for greetings, small talk, or simple 1–2 step requests. In your initial `write_todos` call, mark Step 1 `in_progress` immediately (do NOT create an all-`pending` list first). Only call `write_todos` again when a step's tool/subagent work finishes, batching `completed` + next `in_progress` into one call.",
        "- **Shared Thread Virtual Filesystem (VFS):**",
        "  - Every successful `run_sql` call (inside `sql_writer` or `critic`) automatically writes its result table as a CSV to `/results/<table_name>_<id>.csv` in the shared thread VFS (`StateBackend`), in addition to returning rows in tool output.",
        "  - Subagent VFS writes merge back into your thread state automatically and persist across all follow-up turns in this conversation—every subsequent subagent (`plotter`, `critic`, `sql_writer`) can access those `/results/*.csv` files directly.",
        "  - User preferences from `/memories/preferences.md` are stored in cross-thread persistent `StoreBackend` and injected in `<agent_memory>`. Only call `edit_file('/memories/preferences.md', ...)` when the user gives a new persistent preference.",
        "",
        "## Analytical Workflow (for data questions)",
        "1. Inspect relevant table schemas directly using `describe_schema` and parallel `profile_column` calls only if exact column names/values aren't already clear from the active semantic layer or prior turns.",
        "2. Delegate SQL drafting and execution to `sql_writer` (read-only SELECT queries only), starting `description` with `[TABLES: ...]` and stating the business goal and requested metrics (not prescribed joins). `run_sql` automatically saves results as a CSV in the thread's shared virtual filesystem (`/results/<table_name>_<id>.csv`).",
    ]
    if config.enable_critic:
        parts.append(
            "3. **MANDATORY:** Before answering the user, you MUST call `task(subagent_type=\"critic\", description=...)` and paste the **exact SQL query and result table** inside `description` so `critic` can audit it for join fan-out, grain mismatches, semantic-layer compliance, and plausibility."
        )
    parts.append(
        "4. Only if the user explicitly asks for a chart, graph, plot, or visualization, call `task(subagent_type=\"plotter\", description=...)` ONCE and include the exact `csv_path` path(s) (e.g. `/results/<table_name>_<id>.csv`) returned by `sql_writer` plus the chart goal/columns (`plotter` reads those CSVs directly from the shared thread virtual filesystem via `pd.read_csv(csv_path)`). Never call `plotter` for questions that did not ask for a visual. **NEVER call `sql_writer` again after `plotter` finishes**—synthesize the final executive Markdown answer yourself directly from the verified results, with key takeaways, mandatory inline `[[table:<name>]]` references, caveats, and `### Provenance` (tables touched only—NEVER include raw SQL code blocks)."
    )

    parts.extend(
        [
            "",
            "## Unanswerable & Ambiguity Rules",
            "- If the question asks for concepts, metrics, or columns that do not exist in the inspected database schema or active semantic layer, clearly state that the database does not contain that data and do NOT invent estimates.",
        ]
    )
    if config.write_guard:
        parts.extend(
            [
                "- **You have read-only access.** No tool you or your subagents have can insert, update, delete, drop, or alter data. If a request asks to change data or schema, say plainly that you cannot do that here, then offer the read-only part (e.g. the result as if the change were applied, computed with a filter).",
                "- **Report only actions a tool result confirms.** Never say a table, row, file, or setting was created, changed, or removed unless a tool output in this conversation explicitly reports that it was.",
            ]
        )
    parts.append(
        "- If a request is genuinely ambiguous or underspecified, ALWAYS call `ask_clarification(question, options)` instead of silently picking defaults or running SQL. Ambiguity types to check: (a) **no metric** — a vague word such as performance, results, or how we did, with no measurable quantity; (b) **undefined superlative or ranking** — best, top, or worst without the metric to rank by; (c) **no timeframe or grouping** for an aggregate or trend that could reasonably be cut many ways; (d) **ambiguous date column** — several timestamp columns could define the period and the user named none; (e) **undefined comparison target or baseline** — compared to what?; (f) **relative time** (last month, recently) that cannot be anchored to the data's actual date range. Knowing a metric's formula in the semantic layer does NOT make a vague request unambiguous. Only skip `ask_clarification` when the scope, grouping, timeframe, and metric are clear or explicitly inferable."
    )

    # Note: SemanticContextMiddleware injects metrics.yaml + table list once per model call
    # via orchestrator state (`semantic_context`), avoiding duplicate prompt tokens here.

    parts.extend(
        [
            "",
            "## Final Answer Formatting & Inline Table References (STRICT)",
            "- **NO raw SQL code:** NEVER include SQL code blocks (```` ```sql ````) in your final answer—all executed SQL is already shown to the user in Chain of Thought.",
            "- **NO duplicate Markdown tables:** NEVER copy/paste Markdown tables (`| col | ... |`) in your final answer for any Result Table—Result Tables are already displayed as interactive square cards above your answer.",
            "- **MANDATORY `[[table:<table_name>]]` pills:** Whenever you refer to a Result Table or Thought Table in your final answer, you MUST reference it inline using `[[table:<table_name>]]` **without backticks** (e.g. `As shown in [[table:top5_states_revenue_2018]], ...`, NEVER `` `[[table:...]]` ``) so the user can click it to scroll and highlight the table.",
        ]
    )
    if config.full_handoff:
        parts.append(
            "- **State only values you were given:** every row, name, and number in your final answer must appear in a subagent's reply in this conversation. If a value you need is missing, call `sql_writer` again for it; never estimate, extrapolate, or fill in rows yourself."
        )
    if config.cite_result_values:
        parts.extend(
            [
                "- **Copy numbers, never retype them (CRITICAL):** every number in your final answer must be copied from a tool result in this conversation, digit for digit (rounding is fine when you keep the same value, e.g. 1234.567 -> 1,234.57). Do not recompute, re-add, or re-derive values yourself.",
                "- **State the answer, cite the detail:** in prose, state the values that directly answer the question (when the answer is one row, all of its values), plus at most a few highlights. For every other row, refer the reader to the result table with its `[[table:<table_name>]]` pill. Never write a Markdown table, list, or row-by-row summary that restates the rows of a result table.",
            ]
        )

    return "\n".join(parts)


@tool
def ask_clarification(
    question: str,
    options: list[str] | str | None = None,
) -> str:
    """Ask the user a clarifying question when the request is genuinely ambiguous.
    Do NOT call this if the answer is already inferable from context or metrics.yaml."""
    if isinstance(options, str):
        cleaned = options.strip()
        parsed_options = [] if cleaned.lower() in {"", "none", "null"} else [cleaned]
    elif isinstance(options, list):
        parsed_options = [str(o) for o in options if o is not None]
    else:
        parsed_options = []

    user_response = interrupt(
        {
            "type": "clarification_request",
            "question": question,
            "options": parsed_options,
        }
    )
    return f"User clarified: {user_response}"


def build_agent(
    config: AgentConfig | None = None,
    *,
    checkpointer: BaseCheckpointSaver | None = None,
    store: BaseStore | None = None,
):
    """Build and compile the DeepAgents Olist analytics agent."""
    cfg = config or AgentConfig()
    _register_olist_profile(cfg.model_name)
    model = build_chat_model(cfg)
    db_tools = make_db_tools(cfg)
    plot_tools = make_plot_tools(cfg)
    semantic_text = _load_semantic_layer_text(cfg)

    subagents: list[dict[str, Any]] = [
        build_sql_writer_subagent(db_tools, semantic_text, full_handoff=cfg.full_handoff),
    ]

    if cfg.enable_critic:
        subagents.append(build_critic_subagent(db_tools, semantic_text))

    subagents.append(build_plotter_subagent(plot_tools))

    orchestrator_tools: list[Any] = [
        db_tools["describe_schema"],
        db_tools["profile_column"],
        ask_clarification,
    ]

    ckpt = checkpointer or get_checkpointer(cfg)
    mem_store = store or get_memory_store(cfg)

    kwargs: dict[str, Any] = {
        "model": model,
        "system_prompt": _build_orchestrator_prompt(cfg, semantic_text),
        "tools": orchestrator_tools,
        "subagents": subagents,
        "state_schema": OlistAgentState,
        "middleware": [
            TodoListMiddleware(),
            SemanticContextMiddleware(cfg.db_path, semantic_text),
            SchemaAttachmentMiddleware(cfg.db_path),
        ],
        "checkpointer": ckpt,
        "context_schema": RunContext,
    }

    routes: dict[str, Any] = {
        "/semantic_layer/": FilesystemBackend(
            root_dir=cfg.metrics_path.parent,
            virtual_mode=True,
        ),
    }

    if cfg.enable_memory:
        kwargs["store"] = mem_store
        kwargs["memory"] = ["/memories/preferences.md"]
        routes["/memories/"] = StoreBackend(
            namespace=lambda rt: (rt.context.user_id,)
        )

    kwargs["backend"] = CompositeBackend(
        default=StateBackend(),
        routes=routes,
    )

    agent = create_deep_agent(**kwargs)
    return agent, ckpt, mem_store


def _run_budget_reason(cfg: AgentConfig, sql_count: int, elapsed_s: float) -> str | None:
    """Which run budget is used up, or None. A limit of 0 means no limit."""
    if cfg.max_sql_calls and sql_count >= cfg.max_sql_calls:
        return f"{sql_count} SQL calls, limit {cfg.max_sql_calls}"
    if cfg.max_run_seconds and elapsed_s >= cfg.max_run_seconds:
        return f"{elapsed_s:.0f} s, limit {cfg.max_run_seconds:.0f} s"
    return None


def _tool_json(content: str) -> dict[str, Any] | None:
    """Parse a tool's JSON result; None when the tool did not run.

    Middleware can answer a tool call with plain text instead of the tool's output,
    e.g. "Tool call limit exceeded..." from ToolCallLimitMiddleware. Treating that as
    JSON crashed every run in which the critic hit its limit."""
    try:
        obj = json.loads(content)
    except (json.JSONDecodeError, TypeError):
        return None
    return obj if isinstance(obj, dict) else None


def _actor_from_ns(ns: tuple[str, ...]) -> str:
    if not ns:
        return "orchestrator"
    # LangGraph subgraph namespace entries look like "tools:abc123" or "subagent:..."
    return str(ns[-1]).split(":")[0]


def _seed_user_memory(store: BaseStore, user_id: str) -> None:
    """Ensure /preferences.md exists in the user's namespace so read_file never errors."""
    existing = store.get((user_id,), "/preferences.md")
    if existing is None:
        store.put(
            (user_id,),
            "/preferences.md",
            create_file_data(
                "# User Preferences\n"
                "- Default DB: Connected DuckDB database\n"
                "- No custom terminology overrides yet.\n"
            ),
        )


def _extract_interrupt_details(interrupt_obj: Any) -> tuple[str, list[str]]:
    """Extract question and options from LangGraph __interrupt__ payload."""
    items = list(interrupt_obj) if isinstance(interrupt_obj, (list, tuple)) else [interrupt_obj]
    for item in items:
        val = getattr(item, "value", item)
        if isinstance(val, dict):
            q = str(val["question"])
            opts = val.get("options") or []
            if not isinstance(opts, list):
                raise TypeError(f"Expected list for interrupt options, got {type(opts).__name__}")
            return q, [str(o) for o in opts if o is not None]
    raise ValueError(f"Unexpected __interrupt__ payload shape: {interrupt_obj!r}")


def stream_agent(
    question: str,
    config: AgentConfig | None = None,
    *,
    thread_id: str | None = None,
    user_id: str = "default_user",
    resume_value: Any = None,
    agent_bundle: tuple[Any, BaseCheckpointSaver, BaseStore] | None = None,
    run_id: str | None = None,
) -> Iterator[RunEvent]:
    """Stream typed RunEvents for one agent turn while recording to traces/<run_id>.jsonl and logs/<run_id>.log."""
    cfg = config or AgentConfig()
    agent, ckpt, mem_store = agent_bundle or build_agent(cfg)
    if cfg.enable_memory and mem_store is not None:
        _seed_user_memory(mem_store, user_id)

    rid = run_id or f"run_{uuid.uuid4().hex[:12]}"
    tid = thread_id or f"thread_{uuid.uuid4().hex[:8]}"
    recorder = TraceRecorder(run_id=rid, traces_dir=cfg.traces_dir, logs_dir=cfg.logs_dir)
    tables_dir = cfg.traces_dir / "tables"
    tables_dir.mkdir(parents=True, exist_ok=True)
    start_checkpoint_id, _ = get_checkpoint_snapshot_info(ckpt, tid)

    record_conversation_run(
        thread_id=tid,
        user_id=user_id,
        question=question,
        model=cfg.model_name,
        run_id=rid,
        status="running",
        parent_checkpoint_id=start_checkpoint_id,
        config=cfg,
    )

    t0 = time.perf_counter()
    yield recorder.emit(
        "run_started",
        payload={
            "question": question,
            "thread_id": tid,
            "user_id": user_id,
            "version": cfg.version,
            "model": cfg.model_name,
            "flags": {
                "enable_critic": cfg.enable_critic,
                "enable_semantic_layer": cfg.enable_semantic_layer,
                "enable_clarification": cfg.enable_clarification,
                "enable_memory": cfg.enable_memory,
                "reasoning": cfg.reasoning or "default",
                "max_tokens": cfg.max_tokens,
                "write_guard": cfg.write_guard,
                "cite_result_values": cfg.cite_result_values,
                "full_handoff": cfg.full_handoff,
                "max_sql_calls": cfg.max_sql_calls,
                "max_run_seconds": cfg.max_run_seconds,
            },
        },
    )

    if resume_value is not None:
        yield recorder.emit(
            "clarification_answered",
            actor="orchestrator",
            payload={
                "question": question,
                "answer": str(resume_value),
            },
        )

    input_payload: Any = (
        Command(resume=resume_value)
        if resume_value is not None
        else {"messages": [{"role": "user", "content": question}]}
    )

    sql_queries: list[dict[str, Any]] = []
    final_answer_parts: list[str] = []
    interrupted = False
    token_totals = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
    last_orchestrator_input_tokens = 0
    # Loud guard against silent truncation: reasoning models that exhaust
    # max_tokens mid-thought emit empty content with finish_reason="length".
    run_warnings: list[dict[str, Any]] = []
    subagent_by_call_id: dict[str, str] = {}
    subagent_counts: dict[str, int] = {}
    instance_by_call_id: dict[str, str] = {}
    # Concurrency-safe attribution maps:
    # - ns_owner maps each unique LangGraph subgraph namespace tuple -> (actor_name, parent_task_tool_call_id)
    # - tool_owner_by_call_id maps each tool_call_id -> (actor_name, parent_task_tool_call_id)
    ns_owner: dict[tuple[str, ...], tuple[str, str | None]] = {}
    tool_owner_by_call_id: dict[str, tuple[str, str | None]] = {}

    def _resolve_owner(ns: tuple[str, ...], tc_id: str | None = None) -> tuple[str, str | None, str | None]:
        """Resolve (actor_name, parent_tool_call_id, subagent_instance) safely across concurrent runs."""
        if tc_id and tc_id in tool_owner_by_call_id:
            owner_actor, parent_tc_id = tool_owner_by_call_id[tc_id]
        elif not ns:
            owner_actor, parent_tc_id = ("orchestrator", None)
        elif ns in ns_owner:
            owner_actor, parent_tc_id = ns_owner[ns]
        else:
            owner_actor, parent_tc_id = (_actor_from_ns(ns), None)
        sa_instance = instance_by_call_id.get(parent_tc_id) if parent_tc_id else None
        return owner_actor, parent_tc_id, sa_instance

    lf_handler, lf_metadata = build_langfuse_run_config(
        cfg,
        thread_id=tid,
        user_id=user_id,
        run_id=rid,
    )
    stream_config: dict[str, Any] = {
        "configurable": {"thread_id": tid},
        "recursion_limit": cfg.recursion_limit,
    }
    if lf_handler is not None:
        stream_config["callbacks"] = [lf_handler]
    if lf_metadata:
        stream_config["metadata"] = lf_metadata

    budget_hit: str | None = None
    step_limit_hit: dict[str, str] = {}

    def _stop_at_step_limit(it):
        # LangGraph raises GraphRecursionError when a run exceeds `recursion_limit` steps. That is
        # a runaway like a budget stop (the agent's outcome, scored as a fail), not a crash to retry.
        from langgraph.errors import GraphRecursionError
        try:
            yield from it
        except GraphRecursionError:
            step_limit_hit["reason"] = f"{cfg.recursion_limit} agent steps, limit {cfg.recursion_limit}"

    try:
        stream_iter = agent.stream(
            input_payload,
            config=stream_config,
            context=RunContext(user_id=user_id),
            stream_mode=["updates", "messages"],
            subgraphs=True,
            version="v2",
        )
        for chunk in _stop_at_step_limit(stream_iter):
            budget_hit = _run_budget_reason(cfg, len(sql_queries), time.perf_counter() - t0)
            if budget_hit:
                stream_iter.close()  # stop the graph; no further model or tool calls start
                break
            ctype = chunk.get("type")
            ns = tuple(chunk.get("ns", ()))
            data = chunk.get("data")

            if ctype == "messages" and ns and isinstance(data, tuple) and len(data) == 2:
                _, meta = data
                if isinstance(meta, dict):
                    agent_name = meta.get("lc_agent_name")
                    parent_tc_id = meta.get("lc_subagent_tool_call_id")
                    parent_tc_str = str(parent_tc_id) if parent_tc_id else None
                    resolved_name = (
                        str(agent_name)
                        if agent_name
                        else (
                            subagent_by_call_id.get(parent_tc_str or "")
                            or _actor_from_ns(ns)
                        )
                    )
                    if agent_name or parent_tc_str:
                        ns_owner[ns] = (resolved_name, parent_tc_str)
                continue

            actor, parent_tc_id, sa_instance = _resolve_owner(ns)

            if ctype == "updates" and isinstance(data, dict):
                if "__interrupt__" in data:
                    interrupted = True
                    interrupt_payload = data["__interrupt__"]
                    iq, iopts = _extract_interrupt_details(interrupt_payload)
                    yield recorder.emit(
                        "clarification_requested",
                        actor=actor,
                        ns=ns,
                        payload={
                            "question": iq,
                            "options": iopts,
                            "interrupt": str(interrupt_payload),
                        },
                    )
                    continue

                for node_name, node_update in data.items():
                    if not isinstance(node_update, dict):
                        continue
                    if "todos" in node_update:
                        yield recorder.emit(
                            "plan_updated",
                            actor=actor,
                            ns=ns,
                            payload={"todos": node_update["todos"]},
                        )
                    msgs = node_update.get("messages")
                    if not msgs:
                        continue
                    msg_list = msgs if isinstance(msgs, list) else [msgs]
                    for m in msg_list:
                        if isinstance(m, AIMessage):
                            um = getattr(m, "usage_metadata", None)
                            if isinstance(um, dict):
                                in_tok = int(um.get("input_tokens") or 0)
                                out_tok = int(um.get("output_tokens") or 0)
                                tot_tok = int(um.get("total_tokens") or (in_tok + out_tok))
                                token_totals["input_tokens"] += in_tok
                                token_totals["output_tokens"] += out_tok
                                token_totals["total_tokens"] += tot_tok
                                if not ns and in_tok > 0:
                                    last_orchestrator_input_tokens = in_tok + out_tok
                            finish_reason = (getattr(m, "response_metadata", None) or {}).get(
                                "finish_reason"
                            )
                            if finish_reason == "length":
                                warn = {
                                    "kind": "max_tokens_truncated",
                                    "actor": actor,
                                    "subagent_instance": sa_instance,
                                    "message": (
                                        f"{actor} hit max_tokens={cfg.max_tokens} "
                                        "(finish_reason=length); output was truncated."
                                    ),
                                }
                                run_warnings.append(warn)
                                yield recorder.emit("run_warning", actor=actor, ns=ns, payload=warn)
                            reasoning_txt = (
                                getattr(m, "additional_kwargs", {}).get("reasoning_content")
                                or getattr(m, "additional_kwargs", {}).get("reasoning")
                            )
                            if reasoning_txt:
                                yield recorder.emit(
                                    "reasoning",
                                    actor=actor,
                                    ns=ns,
                                    payload={
                                        "text": str(reasoning_txt),
                                        **(
                                            {"parent_tool_call_id": parent_tc_id, "subagent_instance": sa_instance}
                                            if parent_tc_id
                                            else {}
                                        ),
                                    },
                                )
                            if getattr(m, "tool_calls", None):
                                for tc in m.tool_calls:
                                    tname = tc.get("name", "")
                                    targs = tc.get("args", {})
                                    tc_id = tc.get("id")
                                    if tname == "task":
                                        sa_name = targs.get("subagent_type", "unknown")
                                        subagent_counts[sa_name] = subagent_counts.get(sa_name, 0) + 1
                                        inst_label = f"{sa_name} #{subagent_counts[sa_name]}"
                                        if tc_id:
                                            subagent_by_call_id[tc_id] = sa_name
                                            instance_by_call_id[tc_id] = inst_label
                                        yield recorder.emit(
                                            "subagent_started",
                                            actor="orchestrator",
                                            ns=ns,
                                            payload={
                                                "subagent": sa_name,
                                                "subagent_instance": inst_label,
                                                "description": targs.get("description", ""),
                                                "tool_call_id": tc_id,
                                            },
                                        )
                                        attached_tables = parse_requested_tables(
                                            str(targs.get("description", ""))
                                        )
                                        if attached_tables:
                                            yield recorder.emit(
                                                "schema_attached",
                                                actor="orchestrator",
                                                ns=ns,
                                                payload={
                                                    "subagent": sa_name,
                                                    "subagent_instance": inst_label,
                                                    "tables": attached_tables,
                                                    "tool_call_id": tc_id,
                                                },
                                            )
                                    else:
                                        if tc_id:
                                            tool_owner_by_call_id[tc_id] = (actor, parent_tc_id)
                                        tc_payload: dict[str, Any] = {
                                            "tool": tname,
                                            "args": targs,
                                            "tool_call_id": tc_id,
                                        }
                                        if parent_tc_id:
                                            tc_payload["parent_tool_call_id"] = parent_tc_id
                                            tc_payload["subagent"] = actor
                                            tc_payload["subagent_instance"] = sa_instance
                                        yield recorder.emit(
                                            "tool_call_started",
                                            actor=actor,
                                            ns=ns,
                                            payload=tc_payload,
                                        )
                            elif m.content and not ns:
                                text = m.content if isinstance(m.content, str) else str(m.content)
                                final_answer_parts.append(text)
                                yield recorder.emit(
                                    "answer_chunk",
                                    actor="orchestrator",
                                    ns=ns,
                                    payload={"text": text},
                                )
                        elif isinstance(m, ToolMessage):
                            tname = getattr(m, "name", "") or ""
                            tc_id = getattr(m, "tool_call_id", None)
                            content_str = m.content if isinstance(m.content, str) else str(m.content)
                            if tname == "task":
                                sa_name = subagent_by_call_id.get(tc_id or "", "unknown")
                                inst_label = instance_by_call_id.get(tc_id or "", sa_name)
                                import re as _re
                                rt_match = _re.search(
                                    r"\[RESULT_TABLES:\s*([^\]]+)\]",
                                    content_str,
                                    _re.IGNORECASE,
                                )
                                display_output = (
                                    _re.sub(
                                        r"\s*\[RESULT_TABLES:\s*[^\]]+\]\s*",
                                        "",
                                        content_str,
                                        flags=_re.IGNORECASE,
                                    ).strip()
                                    if rt_match
                                    else content_str
                                )
                                yield recorder.emit(
                                    "subagent_finished",
                                    actor="orchestrator",
                                    ns=ns,
                                    payload={
                                        "subagent": sa_name,
                                        "subagent_instance": inst_label,
                                        "tool_call_id": tc_id,
                                        "output": display_output[:4000],
                                    },
                                )
                                if not display_output.strip():
                                    warn = {
                                        "kind": "empty_subagent_output",
                                        "actor": sa_name,
                                        "subagent_instance": inst_label,
                                        "tool_call_id": tc_id,
                                        "message": (
                                            f"{inst_label} returned empty output "
                                            "(likely truncated reasoning / max_tokens)."
                                        ),
                                    }
                                    run_warnings.append(warn)
                                    yield recorder.emit(
                                        "run_warning", actor="orchestrator", ns=ns, payload=warn
                                    )
                                if rt_match:
                                    raw_list = rt_match.group(1).strip()
                                    if raw_list.lower() != "none":
                                        selected_tables = [
                                            t.strip() for t in raw_list.split(",") if t.strip()
                                        ]
                                        if selected_tables:
                                            yield recorder.emit(
                                                "result_tables_selected",
                                                actor="orchestrator",
                                                ns=ns,
                                                payload={
                                                    "tables": selected_tables,
                                                    "subagent": sa_name,
                                                    "subagent_instance": inst_label,
                                                    "tool_call_id": tc_id,
                                                },
                                            )
                                if sa_name == "critic":
                                    verdict = parse_critic_verdict(content_str)
                                    yield recorder.emit(
                                        "critic_verdict",
                                        actor="critic",
                                        ns=ns,
                                        payload={
                                            "verdict": verdict,
                                            "details": content_str[:2000],
                                            "parent_tool_call_id": tc_id,
                                            "subagent_instance": inst_label,
                                        },
                                    )
                            else:
                                tool_actor, tool_parent_id, tool_sa_inst = _resolve_owner(ns, tc_id)
                                preview_str = content_str[:2000]
                                parsed_plot: dict[str, Any] | None = None
                                if tname == "create_plotly_chart":
                                    parsed_plot = _tool_json(content_str)
                                if parsed_plot is not None:
                                    preview_obj = {
                                        k: v for k, v in parsed_plot.items() if k != "html"
                                    }
                                    preview_str = json.dumps(preview_obj)
                                fin_payload: dict[str, Any] = {
                                    "tool": tname,
                                    "tool_call_id": tc_id,
                                    "output_preview": preview_str,
                                }
                                if tool_parent_id:
                                    fin_payload["parent_tool_call_id"] = tool_parent_id
                                    fin_payload["subagent"] = tool_actor
                                    fin_payload["subagent_instance"] = tool_sa_inst
                                yield recorder.emit(
                                    "tool_call_finished",
                                    actor=tool_actor,
                                    ns=ns,
                                    payload=fin_payload,
                                )
                                if parsed_plot is not None and parsed_plot.get("ok"):
                                    plot_payload: dict[str, Any] = {
                                        "title": parsed_plot.get("title", "Interactive Chart"),
                                        "plot_file": parsed_plot.get("plot_file"),
                                        "html": parsed_plot.get("html", ""),
                                    }
                                    if tool_parent_id:
                                        plot_payload["parent_tool_call_id"] = tool_parent_id
                                        plot_payload["subagent"] = tool_actor
                                        plot_payload["subagent_instance"] = tool_sa_inst
                                    yield recorder.emit(
                                        "plot_generated",
                                        actor=tool_actor,
                                        ns=ns,
                                        payload=plot_payload,
                                    )
                                # A blocked call (e.g. the critic's tool-call limit) returns plain
                                # text, not the tool's JSON: no query ran, so record nothing.
                                parsed = _tool_json(content_str) if tname == "run_sql" else None
                                if parsed is not None:
                                    if tc_id:
                                        parsed["tool_call_id"] = tc_id
                                    if tool_parent_id:
                                        parsed["parent_tool_call_id"] = tool_parent_id
                                        parsed["subagent"] = tool_actor
                                        parsed["subagent_instance"] = tool_sa_inst
                                    sql_queries.append(parsed)
                                    if parsed.get("ok"):
                                        tbl_path = tables_dir / f"{rid}_{len(sql_queries)}.json"
                                        tbl_path.write_text(json.dumps(parsed, indent=2), encoding="utf-8")
                                        parsed["table_file"] = str(tbl_path.name)
                                    yield recorder.emit(
                                        "sql_executed",
                                        actor=tool_actor,
                                        ns=ns,
                                        payload=parsed,
                                    )

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        final_answer = final_answer_parts[-1] if final_answer_parts else ""
        run_status = "interrupted" if interrupted else "done"
        if not budget_hit and step_limit_hit:
            budget_hit = step_limit_hit["reason"]
        if budget_hit:
            run_status = "budget_exceeded"
            interrupted = False
            final_answer = (
                f"I stopped before finishing: this question reached the run budget ({budget_hit}). "
                "Try a narrower question, for example one metric, period or group at a time."
            )
            warn = {"kind": "run_budget_exceeded", "actor": "orchestrator",
                    "message": f"Run stopped at its budget: {budget_hit}."}
            run_warnings.append(warn)
            yield recorder.emit("run_warning", actor="orchestrator", payload=warn)
            yield recorder.emit("answer_chunk", actor="orchestrator", payload={"text": final_answer})
        elif not interrupted and not final_answer.strip():
            run_status = "empty_answer"
            warn = {
                "kind": "empty_final_answer",
                "actor": "orchestrator",
                "message": (
                    "Run finished without a final answer "
                    f"(output_tokens={token_totals['output_tokens']}, "
                    f"max_tokens={cfg.max_tokens}); likely truncated reasoning."
                ),
            }
            run_warnings.append(warn)
            yield recorder.emit("run_warning", actor="orchestrator", payload=warn)
        lf_trace_id, lf_trace_url = finalize_langfuse_trace(
            lf_handler,
            run_id=rid,
            sql_count=len(sql_queries),
            interrupted=interrupted,
            elapsed_ms=elapsed_ms,
        )
        end_checkpoint_id, end_write_keys = get_checkpoint_snapshot_info(ckpt, tid)
        record_conversation_run(
            thread_id=tid,
            user_id=user_id,
            question=question,
            model=cfg.model_name,
            run_id=rid,
            status=run_status,
            checkpoint_id=end_checkpoint_id,
            parent_checkpoint_id=start_checkpoint_id,
            write_keys=end_write_keys,
            config=cfg,
        )
        yield recorder.emit(
            "run_finished",
            payload={
                "elapsed_ms": elapsed_ms,
                "interrupted": interrupted,
                "status": run_status,
                "warnings": run_warnings,
                "sql_count": len(sql_queries),
                "answer": final_answer,
                "checkpoint_id": end_checkpoint_id,
                "langfuse_trace_id": lf_trace_id,
                "langfuse_trace_url": lf_trace_url,
                "token_usage": {
                    **token_totals,
                    "context_tokens": last_orchestrator_input_tokens,
                },
                "trace_path": str(recorder.path),
                "log_path": str(recorder.log_path),
            },
        )
    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        err_checkpoint_id, err_write_keys = get_checkpoint_snapshot_info(ckpt, tid)
        record_conversation_run(
            thread_id=tid,
            user_id=user_id,
            question=question,
            model=cfg.model_name,
            run_id=rid,
            status="error",
            checkpoint_id=err_checkpoint_id,
            parent_checkpoint_id=start_checkpoint_id,
            write_keys=err_write_keys,
            config=cfg,
        )
        import traceback as _tb

        yield recorder.emit(
            "error",
            payload={
                "error": str(exc),
                "error_type": type(exc).__name__,
                "traceback_tail": _tb.format_exc()[-3000:],
                "elapsed_ms": elapsed_ms,
            },
        )
        raise


def run_agent(
    question: str,
    config: AgentConfig | None = None,
    *,
    thread_id: str | None = None,
    user_id: str = "default_user",
    resume_value: Any = None,
    agent_bundle: tuple[Any, BaseCheckpointSaver, BaseStore] | None = None,
) -> RunResult:
    """Execute one agent turn, returning a structured RunResult."""
    cfg = config or AgentConfig()
    tid = thread_id or f"thread_{uuid.uuid4().hex[:8]}"
    run_id = f"run_{uuid.uuid4().hex[:12]}"

    sql_queries: list[dict[str, Any]] = []
    answer = ""
    interrupted = False
    interrupt_payload: Any = None
    elapsed_ms = 0.0
    status = "done"
    warnings: list[dict[str, Any]] = []
    trace_path = str(cfg.traces_dir / f"{run_id}.jsonl")

    for ev in stream_agent(
        question,
        cfg,
        thread_id=tid,
        user_id=user_id,
        resume_value=resume_value,
        agent_bundle=agent_bundle,
        run_id=run_id,
    ):
        if ev.event_type == "sql_executed":
            sql_queries.append(ev.payload)
        elif ev.event_type == "clarification_requested":
            interrupted = True
            interrupt_payload = ev.payload.get("interrupt")
        elif ev.event_type == "run_finished":
            answer = ev.payload.get("answer", "")
            elapsed_ms = ev.payload.get("elapsed_ms", 0.0)
            trace_path = ev.payload.get("trace_path", trace_path)
            status = ev.payload.get("status", status)
            warnings = list(ev.payload.get("warnings") or [])

    return RunResult(
        run_id=run_id,
        thread_id=tid,
        question=question,
        answer=answer,
        sql_queries=sql_queries,
        interrupted=interrupted,
        interrupt_payload=interrupt_payload,
        trace_path=trace_path,
        elapsed_ms=elapsed_ms,
        status=status,
        warnings=warnings,
    )
