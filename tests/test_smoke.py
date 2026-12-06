"""Smoke tests for guardrails, read-only DuckDB tools, and DeepAgents compilation."""

import json
from typing import Any

from deepagents import create_deep_agent
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langgraph.checkpoint.memory import MemorySaver
from langgraph.store.memory import InMemoryStore

from agent.config import AgentConfig, RunContext
from agent.guardrails import validate_read_only_sql
from agent.orchestrator import build_agent, stream_agent
from agent.subagents import build_critic_subagent, build_plotter_subagent, build_sql_writer_subagent
from agent.tools.db_tools import make_db_tools
from agent.tools.plot_tools import make_plot_tools, validate_plotly_code


def test_guardrails_blocks_writes():
    assert validate_read_only_sql("SELECT 1")[0] is True
    assert validate_read_only_sql("WITH cte AS (SELECT 1) SELECT * FROM cte")[0] is True
    assert validate_read_only_sql("DROP TABLE orders")[0] is False
    assert validate_read_only_sql("DELETE FROM orders WHERE 1=1")[0] is False
    assert validate_read_only_sql("SELECT 1; DROP TABLE orders;")[0] is False


def test_db_tools_read_only():
    cfg = AgentConfig()
    tools = make_db_tools(cfg)

    schema = json.loads(tools["describe_schema"].invoke({"table_names": ["orders"]}))
    assert schema["orders"]["row_count"] == 99441

    res = json.loads(tools["run_sql"].invoke({"sql": "SELECT COUNT(*) AS n FROM orders"}))
    assert res["ok"] is True
    assert res["rows"] == [[99441]]

    blocked = json.loads(tools["run_sql"].invoke({"sql": "DELETE FROM orders"}))
    assert blocked["ok"] is False


def test_build_agent_compiles():
    cfg = AgentConfig()
    agent, ckpt, store = build_agent(cfg)
    assert agent is not None
    assert ckpt is not None
    assert store is not None


def test_prompts_are_dataset_agnostic_when_semantic_layer_disabled():
    cfg = AgentConfig(enable_semantic_layer=False)
    tools = make_db_tools(cfg)
    sw = build_sql_writer_subagent(tools, semantic_text="")
    cr = build_critic_subagent(tools, semantic_text="")
    for prompt in (sw["system_prompt"], cr["system_prompt"]):
        low = prompt.lower()
        assert "olist" not in low
        assert "order_payments" not in low
        assert "customer_unique_id" not in low
        assert "category_translation" not in low


def test_plotly_ast_guardrails_and_rendering(tmp_path):
    assert validate_plotly_code("import os\nprint(os.getcwd())")[0] is False
    assert validate_plotly_code("open('secret.txt').read()")[0] is False
    cfg = AgentConfig(traces_dir=tmp_path / "traces", logs_dir=tmp_path / "logs")
    plot_tools = make_plot_tools(cfg)
    plotter = build_plotter_subagent(plot_tools)
    assert plotter["name"] == "plotter"
    res = json.loads(
        plot_tools["create_plotly_chart"].invoke(
            {
                "python_code": "import plotly.express as px\nfig = px.bar(x=['SP', 'RJ'], y=[100, 50], title='Test')",
                "title": "Test Revenue",
            }
        )
    )
    assert res["ok"] is True
    assert "<div" in res["html"] or "plotly" in res["html"].lower()
    assert (tmp_path / "traces" / "plots" / res["plot_file"]).exists()


def test_concurrent_subagent_tool_tagging(tmp_path):
    """Verify two concurrent instances of the same subagent + critic tag tools safely."""

    class ThreadSafeMockModel(BaseChatModel):
        role: str

        @property
        def _llm_type(self) -> str:
            return "mock"

        def bind_tools(self, tools: Any, **kwargs: Any) -> "ThreadSafeMockModel":
            return self

        def _generate(self, messages: list[Any], stop: Any = None, run_manager: Any = None, **kwargs: Any) -> ChatResult:
            last = messages[-1]
            if self.role == "orchestrator":
                if not any(isinstance(m, ToolMessage) for m in messages):
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "describe_schema", "args": {"table_names": ["orders"]}, "id": "tc_orch_schema"},
                            {"name": "task", "args": {"subagent_type": "sql_writer", "description": "JOB_ALPHA"}, "id": "tc_sa_alpha"},
                            {"name": "task", "args": {"subagent_type": "sql_writer", "description": "JOB_BETA"}, "id": "tc_sa_beta"},
                        ],
                    )
                elif sum(1 for m in messages if isinstance(m, ToolMessage)) == 3:
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "task", "args": {"subagent_type": "critic", "description": "AUDIT_BOTH"}, "id": "tc_sa_critic"},
                        ],
                    )
                else:
                    msg = AIMessage(content="All parallel checks complete.")
            elif self.role == "sql_writer":
                if isinstance(last, ToolMessage):
                    msg = AIMessage(content="SQL finished.")
                else:
                    text = str(last.content)
                    if "JOB_ALPHA" in text:
                        msg = AIMessage(
                            content="",
                            tool_calls=[
                                {"name": "run_sql", "args": {"sql": "SELECT 1 AS alpha_a"}, "id": "tc_alpha_1"},
                                {"name": "run_sql", "args": {"sql": "SELECT 2 AS alpha_b"}, "id": "tc_alpha_2"},
                            ],
                        )
                    else:
                        msg = AIMessage(
                            content="",
                            tool_calls=[
                                {"name": "run_sql", "args": {"sql": "SELECT 3 AS beta_a"}, "id": "tc_beta_1"},
                            ],
                        )
            else:  # critic
                if isinstance(last, ToolMessage):
                    msg = AIMessage(content="VERDICT: PASS\nLooks good.")
                else:
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {"name": "run_sql", "args": {"sql": "SELECT COUNT(*) AS n FROM orders"}, "id": "tc_critic_1"},
                        ],
                    )
            return ChatResult(generations=[ChatGeneration(message=msg)])

    cfg = AgentConfig(
        traces_dir=tmp_path / "traces",
        logs_dir=tmp_path / "logs",
        checkpoint_db_path=tmp_path / "ckpt.db",
        memory_db_path=tmp_path / "mem.db",
        enable_memory=False,
    )
    db_tools = make_db_tools(cfg)
    subagents = [
        {
            **build_sql_writer_subagent(db_tools),
            "model": ThreadSafeMockModel(role="sql_writer"),
        },
        {
            **build_critic_subagent(db_tools),
            "model": ThreadSafeMockModel(role="critic"),
        },
    ]
    agent = create_deep_agent(
        model=ThreadSafeMockModel(role="orchestrator"),
        tools=[db_tools["describe_schema"], db_tools["profile_column"]],
        subagents=subagents,
        checkpointer=MemorySaver(),
        context_schema=RunContext,
    )

    events = list(
        stream_agent(
            "Run concurrent test",
            cfg,
            agent_bundle=(agent, MemorySaver(), InMemoryStore()),
            run_id="run_test_parallel",
        )
    )

    tool_starts = {e.payload["tool_call_id"]: e for e in events if e.event_type == "tool_call_started"}
    tool_ends = {e.payload["tool_call_id"]: e for e in events if e.event_type == "tool_call_finished"}
    sql_events = [e for e in events if e.event_type == "sql_executed"]

    # No event should ever degrade to generic actor="tools"
    assert all(e.actor != "tools" for e in events)

    assert tool_starts["tc_orch_schema"].actor == "orchestrator"
    assert tool_ends["tc_orch_schema"].actor == "orchestrator"

    # Concurrent sql_writer instances remain cleanly attributed to their exact spawning task
    for tc_id in ("tc_alpha_1", "tc_alpha_2"):
        assert tool_starts[tc_id].actor == "sql_writer"
        assert tool_ends[tc_id].actor == "sql_writer"
        assert tool_starts[tc_id].payload["parent_tool_call_id"] == "tc_sa_alpha"
        assert tool_ends[tc_id].payload["parent_tool_call_id"] == "tc_sa_alpha"
        assert tool_starts[tc_id].payload["subagent_instance"] == "sql_writer #1"

    assert tool_starts["tc_beta_1"].actor == "sql_writer"
    assert tool_ends["tc_beta_1"].actor == "sql_writer"
    assert tool_starts["tc_beta_1"].payload["parent_tool_call_id"] == "tc_sa_beta"
    assert tool_ends["tc_beta_1"].payload["parent_tool_call_id"] == "tc_sa_beta"
    assert tool_starts["tc_beta_1"].payload["subagent_instance"] == "sql_writer #2"

    assert tool_starts["tc_critic_1"].actor == "critic"
    assert tool_ends["tc_critic_1"].actor == "critic"
    assert tool_starts["tc_critic_1"].payload["parent_tool_call_id"] == "tc_sa_critic"
    assert tool_starts["tc_critic_1"].payload["subagent_instance"] == "critic #1"

    assert len(sql_events) == 4
    sql_by_sql = {e.payload["sql"]: e for e in sql_events}
    assert sql_by_sql["SELECT 1 AS alpha_a"].payload["subagent_instance"] == "sql_writer #1"
    assert sql_by_sql["SELECT 3 AS beta_a"].payload["subagent_instance"] == "sql_writer #2"
    assert sql_by_sql["SELECT COUNT(*) AS n FROM orders"].payload["subagent_instance"] == "critic #1"


def test_clarification_answered_event_emitted_on_resume(tmp_path):
    """Turn 1 interrupt + Turn 2 resume records both clarification_requested and clarification_answered."""
    from langchain_core.tools import tool as lc_tool
    from langgraph.types import interrupt as lg_interrupt

    @lc_tool
    def ask_clarification(question: str, options: str = "") -> str:
        """Pause for clarification."""
        parsed = [o.strip() for o in options.split("|") if o.strip()]
        resp = lg_interrupt({"type": "clarification_request", "question": question, "options": parsed})
        return f"User clarified: {resp}"

    class ClarifyMockModel(BaseChatModel):
        @property
        def _llm_type(self) -> str:
            return "clarify-mock"

        def bind_tools(self, tools, **kwargs):
            return self

        def _generate(self, messages, stop=None, run_manager=None, **kwargs):
            last = messages[-1]
            if isinstance(last, ToolMessage):
                msg = AIMessage(content=f"Done with clarification: {last.content}")
            else:
                msg = AIMessage(
                    content="",
                    tool_calls=[
                        {
                            "name": "ask_clarification",
                            "args": {
                                "question": "Which state and timeframe?",
                                "options": "SP Q3 2018|RJ 2018",
                            },
                            "id": "tc_clar_1",
                        }
                    ],
                )
            return ChatResult(generations=[ChatGeneration(message=msg)])

    cfg = AgentConfig(
        traces_dir=tmp_path / "traces",
        logs_dir=tmp_path / "logs",
        checkpoint_db_path=tmp_path / "ckpt.db",
        memory_db_path=tmp_path / "mem.db",
        enable_memory=False,
    )
    checkpointer = MemorySaver()
    store = InMemoryStore()
    agent = create_deep_agent(
        model=ClarifyMockModel(),
        tools=[ask_clarification],
        checkpointer=checkpointer,
        context_schema=RunContext,
    )

    t1_events = list(
        stream_agent(
            "Top states?",
            cfg,
            thread_id="thr_clar",
            agent_bundle=(agent, checkpointer, store),
            run_id="run_clar_1",
        )
    )
    req_evs = [e for e in t1_events if e.event_type == "clarification_requested"]
    assert len(req_evs) == 1
    assert req_evs[0].payload["question"] == "Which state and timeframe?"
    assert req_evs[0].payload["options"] == ["SP Q3 2018", "RJ 2018"]
    t1_fin = [e for e in t1_events if e.event_type == "run_finished"][-1]
    assert t1_fin.payload["interrupted"] is True

    t2_events = list(
        stream_agent(
            "Top states?",
            cfg,
            thread_id="thr_clar",
            resume_value="SP Q3 2018",
            agent_bundle=(agent, checkpointer, store),
            run_id="run_clar_2",
        )
    )
    ans_evs = [e for e in t2_events if e.event_type == "clarification_answered"]
    assert len(ans_evs) == 1
    assert ans_evs[0].actor == "orchestrator"
    assert ans_evs[0].payload["question"] == "Top states?"
    assert ans_evs[0].payload["answer"] == "SP Q3 2018"
    t2_fin = [e for e in t2_events if e.event_type == "run_finished"][-1]
    assert t2_fin.payload["interrupted"] is False
    assert "SP Q3 2018" in t2_fin.payload["answer"]


def test_sql_csv_persists_in_thread_vfs_for_plotter(tmp_path):
    """run_sql writes CSV into StateBackend `files` channel, persisting across subagents and turns."""

    class VfsMockModel(BaseChatModel):
        role: str

        @property
        def _llm_type(self) -> str:
            return "vfs-mock"

        def bind_tools(self, tools, **kwargs):
            return self

        def _generate(self, messages, stop=None, run_manager=None, **kwargs):
            last = messages[-1]
            if self.role == "orchestrator":
                if isinstance(last, ToolMessage):
                    content_str = str(last.content)
                    if "CSV_SAVED:" in content_str and "plot_file" not in content_str:
                        csv_path = content_str.split("CSV_SAVED:")[1].strip().splitlines()[0]
                        msg = AIMessage(
                            content="",
                            tool_calls=[
                                {
                                    "name": "task",
                                    "args": {
                                        "subagent_type": "plotter",
                                        "description": f"Plot using {csv_path}",
                                    },
                                    "id": "tc_vfs_plot",
                                }
                            ],
                        )
                    else:
                        msg = AIMessage(content="Chart generated from VFS CSV.")
                else:
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {
                                "name": "task",
                                "args": {
                                    "subagent_type": "sql_writer",
                                    "description": "Count orders",
                                },
                                "id": "tc_vfs_sql",
                            }
                        ],
                    )
            elif self.role == "sql_writer":
                if isinstance(last, ToolMessage):
                    data = json.loads(str(last.content))
                    msg = AIMessage(content=f"CSV_SAVED:{data['csv_path']}")
                else:
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {
                                "name": "run_sql",
                                "args": {"sql": "SELECT 'delivered' AS status, COUNT(*) AS cnt FROM orders"},
                                "id": "tc_run_sql_vfs",
                            }
                        ],
                    )
            else:  # plotter
                if isinstance(last, ToolMessage):
                    msg = AIMessage(content=str(last.content))
                else:
                    # Extract csv_path directly from the task description
                    text = str(last.content)
                    csv_path = next(w for w in text.split() if w.startswith("/results/"))
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {
                                "name": "create_plotly_chart",
                                "args": {
                                    "csv_path": "None",
                                    "title": "Orders by Status",
                                    "python_code": f"import pandas as pd\ndf2 = pd.read_csv('{csv_path}')\nfig = px.bar(df2, x='status', y='cnt', title='Orders by Status')",
                                },
                                "id": "tc_make_plot_vfs",
                            }
                        ],
                    )
            return ChatResult(generations=[ChatGeneration(message=msg)])

    cfg = AgentConfig(
        traces_dir=tmp_path / "traces",
        logs_dir=tmp_path / "logs",
        checkpoint_db_path=tmp_path / "ckpt.db",
        memory_db_path=tmp_path / "mem.db",
        enable_memory=False,
    )
    db_tools = make_db_tools(cfg)
    plot_tools = make_plot_tools(cfg)
    checkpointer = MemorySaver()
    store = InMemoryStore()
    agent = create_deep_agent(
        model=VfsMockModel(role="orchestrator"),
        tools=[db_tools["describe_schema"]],
        subagents=[
            {**build_sql_writer_subagent(db_tools), "model": VfsMockModel(role="sql_writer")},
            {**build_plotter_subagent(plot_tools), "model": VfsMockModel(role="plotter")},
        ],
        checkpointer=checkpointer,
        context_schema=RunContext,
    )

    events = list(
        stream_agent(
            "Plot orders",
            cfg,
            thread_id="thr_vfs_test",
            agent_bundle=(agent, checkpointer, store),
            run_id="run_vfs_1",
        )
    )

    sql_evs = [e for e in events if e.event_type == "sql_executed"]
    plot_evs = [e for e in events if e.event_type == "plot_generated"]
    assert len(sql_evs) == 1
    csv_path = sql_evs[0].payload.get("csv_path")
    assert csv_path and csv_path.startswith("/results/sql_") and csv_path.endswith(".csv")

    # Verify describe_schema("None") & create_plotly_chart(csv_path="None") + pd.read_csv(vfs_path)
    schema_none = json.loads(db_tools["describe_schema"].invoke({"table_names": "None"}))
    assert "orders" in schema_none

    assert len(plot_evs) == 1
    html = plot_evs[0].payload["html"]
    assert "#0b0f19" in html
    assert "#e2e8f0" in html

    # Verify the CSV file remains in the checkpointed parent thread state across turns
    snap = agent.get_state({"configurable": {"thread_id": "thr_vfs_test"}})
    assert csv_path in snap.values.get("files", {})


def test_checkpoint_truncation_preserves_delta_state_and_vfs(tmp_path, monkeypatch):
    """Verify real SqliteSaver + DeltaChannel truncation across multi-turn DeepAgents runs."""
    from fastapi.testclient import TestClient

    import api.main as api_main
    from agent.orchestrator import ask_clarification
    from agent.persistence import (
        get_checkpointer,
        get_conversation_detail,
        get_memory_store,
        truncate_conversation_to_run,
    )

    class MultiTurnMockModel(BaseChatModel):
        role: str

        @property
        def _llm_type(self) -> str:
            return "mock"

        def bind_tools(self, tools: Any, **kwargs: Any) -> "MultiTurnMockModel":
            return self

        def _generate(self, messages: list[Any], stop: Any = None, run_manager: Any = None, **kwargs: Any) -> ChatResult:
            last = messages[-1]
            if self.role == "orchestrator":
                if isinstance(last, ToolMessage):
                    msg = AIMessage(content=f"Done: {last.content}")
                else:
                    text = str(last.content)
                    if "clarify" in text.lower():
                        msg = AIMessage(
                            content="",
                            tool_calls=[
                                {
                                    "name": "ask_clarification",
                                    "args": {"question": "Which region?", "options": ["All", "SP"]},
                                    "id": "tc_clarify_1",
                                }
                            ],
                        )
                    else:
                        turn_tag = "SECOND" if "second" in text.lower() else ("THIRD" if "third" in text.lower() else "FIRST")
                        msg = AIMessage(
                            content="",
                            tool_calls=[
                                {
                                    "name": "task",
                                    "args": {"subagent_type": "sql_writer", "description": turn_tag},
                                    "id": f"tc_task_{turn_tag}_{len(messages)}",
                                }
                            ],
                        )
            else:  # sql_writer
                if isinstance(last, ToolMessage):
                    data = json.loads(str(last.content))
                    msg = AIMessage(content=f"CSV_SAVED:{data['csv_path']}")
                else:
                    text = str(last.content)
                    label = "turn2" if "SECOND" in text else ("turn3" if "THIRD" in text else "turn1")
                    msg = AIMessage(
                        content="",
                        tool_calls=[
                            {
                                "name": "run_sql",
                                "args": {"sql": f"SELECT '{label}' AS tag, COUNT(*) AS cnt FROM orders"},
                                "id": f"tc_sql_{label}",
                            }
                        ],
                    )
            return ChatResult(generations=[ChatGeneration(message=msg)])

    cfg = AgentConfig(
        traces_dir=tmp_path / "traces",
        logs_dir=tmp_path / "logs",
        checkpoint_db_path=tmp_path / "checkpoints.db",
        memory_db_path=tmp_path / "memory_store.db",
        enable_memory=False,
    )
    db_tools = make_db_tools(cfg)
    saver = get_checkpointer(cfg)
    store = get_memory_store(cfg)
    agent = create_deep_agent(
        model=MultiTurnMockModel(role="orchestrator"),
        tools=[db_tools["describe_schema"], ask_clarification],
        subagents=[
            {**build_sql_writer_subagent(db_tools), "model": MultiTurnMockModel(role="sql_writer")},
        ],
        checkpointer=saver,
        store=store,
        context_schema=RunContext,
    )
    bundle = (agent, saver, store)
    tid = "thr_truncate_test"

    evs1 = list(stream_agent("First query", cfg, thread_id=tid, agent_bundle=bundle, run_id="run_t1"))
    csv1 = next(e.payload["csv_path"] for e in evs1 if e.event_type == "sql_executed")
    evs2 = list(stream_agent("Second query", cfg, thread_id=tid, agent_bundle=bundle, run_id="run_t2"))
    csv2 = next(e.payload["csv_path"] for e in evs2 if e.event_type == "sql_executed")

    snap_before = agent.get_state({"configurable": {"thread_id": tid}})
    files_before = snap_before.values.get("files", {})
    assert csv1 in files_before and csv2 in files_before

    # Truncate via FastAPI restore endpoint back to run_t1
    monkeypatch.setattr(api_main, "AgentConfig", lambda **kw: cfg)
    client = TestClient(api_main.app)
    resp = client.post(f"/api/threads/{tid}/restore", json={"run_id": "run_t1"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["checkpoint_truncated"] is True
    assert body["deleted_checkpoints"] > 0
    assert body["kept_run_ids"] == ["run_t1"]
    assert body["removed_run_ids"] == ["run_t2"]

    snap_after = agent.get_state({"configurable": {"thread_id": tid}})
    files_after = snap_after.values.get("files", {})
    assert csv1 in files_after
    assert csv2 not in files_after
    msgs_after = snap_after.values.get("messages", [])
    assert not any("Second query" in str(m.content) for m in msgs_after)

    # Continuing from truncated thread builds cleanly on run_t1 state
    evs3 = list(stream_agent("Third query", cfg, thread_id=tid, agent_bundle=bundle, run_id="run_t3"))
    csv3 = next(e.payload["csv_path"] for e in evs3 if e.event_type == "sql_executed")
    snap_branch = agent.get_state({"configurable": {"thread_id": tid}})
    files_branch = snap_branch.values.get("files", {})
    assert csv1 in files_branch and csv3 in files_branch and csv2 not in files_branch

    detail = get_conversation_detail(tid, config=cfg)
    assert detail is not None and detail["run_ids"] == ["run_t1", "run_t3"]

    # Interrupt + resume + rewind back to interrupted checkpoint
    tid_int = "thr_truncate_int"
    evs_i1 = list(stream_agent("Please clarify metrics", cfg, thread_id=tid_int, agent_bundle=bundle, run_id="run_i1"))
    assert any(e.event_type == "clarification_requested" for e in evs_i1)
    evs_i2 = list(
        stream_agent(
            "Clarification: All",
            cfg,
            thread_id=tid_int,
            resume_value="All",
            agent_bundle=bundle,
            run_id="run_i2",
        )
    )
    assert any(e.event_type == "run_finished" and not e.payload.get("interrupted") for e in evs_i2)

    rewound = truncate_conversation_to_run(tid_int, "run_i1", config=cfg)
    assert rewound is not None and rewound["status"] == "interrupted" and rewound["checkpoint_truncated"] is True

    evs_i3 = list(
        stream_agent(
            "Clarification: SP",
            cfg,
            thread_id=tid_int,
            resume_value="SP",
            agent_bundle=bundle,
            run_id="run_i3",
        )
    )
    assert any("Clarification: SP" in str(m.content) or "User clarified: SP" in str(m.content) for m in agent.get_state({"configurable": {"thread_id": tid_int}}).values.get("messages", []))
    assert any(e.event_type == "run_finished" and not e.payload.get("interrupted") for e in evs_i3)
