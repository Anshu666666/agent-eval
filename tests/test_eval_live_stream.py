"""Tests for live eval SSE streaming, RunEventHub replay/tail, and error handling."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path

from fastapi.testclient import TestClient

import api.main as api_main
import evals.store as eval_store
from agent.events import RunEvent


def _isolate_eval_db(monkeypatch, tmp_path: Path) -> Path:
    db_file = tmp_path / "evals.db"
    monkeypatch.setattr(eval_store, "_resolve_db_path", lambda config=None, db_path=None: db_file.resolve())
    return db_file


def _parse_sse_events(body: str) -> list[dict]:
    events = []
    for line in body.splitlines():
        if line.startswith("data: "):
            events.append(json.loads(line[6:]))
    return events


def _make_ev(run_id: str, seq: int, event_type: str, payload: dict, actor: str = "orchestrator") -> RunEvent:
    return RunEvent(
        run_id=run_id,
        seq=seq,
        event_type=event_type,
        actor=actor,
        ns=[],
        payload=payload,
    )


def test_eval_run_stream_succeeds_with_trajectory_list_evaluator(monkeypatch, tmp_path: Path):
    _isolate_eval_db(monkeypatch, tmp_path)
    def fake_stream_agent(question, cfg, *, thread_id, user_id, agent_bundle, run_id, **kw):
        yield _make_ev(run_id, 1, "run_started", {"question": question, "thread_id": thread_id, "model": cfg.model_name})
        yield _make_ev(run_id, 2, "tool_call_started", {"tool": "run_sql"}, actor="sql_writer")
        yield _make_ev(
            run_id,
            3,
            "sql_executed",
            {
                "ok": True,
                "sql": "SELECT order_status, COUNT(*) AS order_count FROM orders GROUP BY order_status ORDER BY order_count DESC",
                "rows": [
                    ["delivered", 96478],
                    ["shipped", 1107],
                    ["canceled", 625],
                    ["unavailable", 609],
                    ["invoiced", 314],
                    ["processing", 301],
                    ["created", 5],
                    ["approved", 2],
                ],
                "row_count": 8,
            },
            actor="sql_writer",
        )
        yield _make_ev(run_id, 4, "answer_chunk", {"text": "Delivered is the highest with 96,478 orders."})
        yield _make_ev(
            run_id,
            5,
            "run_finished",
            {"answer": "Delivered is the highest with 96,478 orders.", "elapsed_ms": 1230.0, "interrupted": False},
        )

    monkeypatch.setattr(api_main, "_get_bundle", lambda cfg: ("fake_agent", None, None))
    monkeypatch.setattr(api_main, "stream_agent", fake_stream_agent)

    client = TestClient(api_main.app)
    with client.stream("POST", "/api/evals/run/stream", json={"case_id": "olist-001", "preset": "fast"}) as resp:
        assert resp.status_code == 200
        text = resp.read().decode("utf-8")

    events = _parse_sse_events(text)
    types = [e["type"] for e in events]
    assert "eval_started" in types
    assert "gold_computed" in types
    assert "agent_sql" in types
    assert "eval_scores" in types
    assert "eval_finished" in types
    assert "eval_error" not in types

    scores_ev = next(e for e in events if e["type"] == "eval_scores")
    by_name = {s["name"]: s["value"] for s in scores_ev["scores"]}
    assert by_name["sql_execution_match"] == 1.0
    assert by_name["semantic_layer_compliance"] == 1.0
    assert by_name["guardrail_read_only"] is True
    assert by_name["tier_d_behavior"] == 1.0
    assert by_name["sql_calls_count"] == 1.0
    assert by_name["item_latency_s"] == 1.23


def test_live_run_stream_replays_past_and_tails_live_events(monkeypatch, tmp_path: Path):
    _isolate_eval_db(monkeypatch, tmp_path)
    mid_reached = threading.Event()
    release_finish = threading.Event()
    captured: dict[str, str] = {}

    def fake_stream_agent(question, cfg, *, thread_id, user_id, agent_bundle, run_id, **kw):
        captured["run_id"] = run_id
        captured["thread_id"] = thread_id
        yield _make_ev(run_id, 1, "run_started", {"question": question, "thread_id": thread_id, "model": cfg.model_name})
        yield _make_ev(run_id, 2, "sql_executed", {"ok": True, "sql": "SELECT 1", "rows": [[1]], "row_count": 1}, actor="sql_writer")
        mid_reached.set()
        assert release_finish.wait(timeout=5.0), "Timed out waiting for subscriber"
        yield _make_ev(run_id, 3, "answer_chunk", {"text": "Done"})
        yield _make_ev(run_id, 4, "run_finished", {"answer": "Done", "elapsed_ms": 500.0, "interrupted": False})

    monkeypatch.setattr(api_main, "_get_bundle", lambda cfg: ("fake_agent", None, None))
    monkeypatch.setattr(api_main, "stream_agent", fake_stream_agent)

    client = TestClient(api_main.app)
    eval_events_holder: list[dict] = []

    def consume_eval():
        with client.stream("POST", "/api/evals/run/stream", json={"case_id": "olist-001", "preset": "fast"}) as resp:
            assert resp.status_code == 200
            eval_events_holder.extend(_parse_sse_events(resp.read().decode("utf-8")))

    t_eval = threading.Thread(target=consume_eval)
    t_eval.start()

    assert mid_reached.wait(timeout=5.0), "Eval did not reach midpoint"
    run_id = captured["run_id"]

    # Attach subscriber mid-flight: must get seq 1 & 2 immediately, then live seq 3 & 4
    received: list[dict] = []
    with client.stream("GET", f"/api/runs/{run_id}/stream") as resp:
        assert resp.status_code == 200
        for line in resp.iter_lines():
            if not line.startswith("data: "):
                continue
            ev = json.loads(line[6:])
            received.append(ev)
            if ev["seq"] == 2:
                release_finish.set()

    t_eval.join(timeout=5.0)
    assert not t_eval.is_alive()
    assert [e["seq"] for e in received] == [1, 2, 3, 4]
    assert [e["event_type"] for e in received] == ["run_started", "sql_executed", "answer_chunk", "run_finished"]
    assert any(e["type"] == "eval_finished" for e in eval_events_holder)


def test_eval_run_stream_emits_eval_error_on_worker_exception(monkeypatch, tmp_path: Path):
    _isolate_eval_db(monkeypatch, tmp_path)
    def failing_stream_agent(question, cfg, *, thread_id, user_id, agent_bundle, run_id, **kw):
        yield _make_ev(run_id, 1, "run_started", {"question": question, "thread_id": thread_id})
        raise RuntimeError("429 Rate limit exceeded")

    monkeypatch.setattr(api_main, "_get_bundle", lambda cfg: ("fake_agent", None, None))
    monkeypatch.setattr(api_main, "stream_agent", failing_stream_agent)

    client = TestClient(api_main.app)
    with client.stream("POST", "/api/evals/run/stream", json={"case_id": "olist-001", "preset": "fast"}) as resp:
        assert resp.status_code == 200
        events = _parse_sse_events(resp.read().decode("utf-8"))

    err_ev = next((e for e in events if e["type"] == "eval_error"), None)
    assert err_ev is not None
    assert "429 Rate limit exceeded" in err_ev["error"]

    # Subscribing to the failed run also terminates cleanly and includes the error RunEvent
    run_id = err_ev["run_id"]
    with client.stream("GET", f"/api/runs/{run_id}/stream") as resp:
        assert resp.status_code == 200
        run_events = _parse_sse_events(resp.read().decode("utf-8"))
    assert [e["event_type"] for e in run_events] == ["run_started", "error"]


def test_run_stream_replays_persisted_jsonl_and_validates_id(tmp_path: Path, monkeypatch):
    rid = f"run_file_replay_{int(time.time() * 1000)}"
    trace_file = tmp_path / f"{rid}.jsonl"
    sample = _make_ev(rid, 1, "run_started", {"question": "hi"})
    trace_file.write_text(sample.model_dump_json() + "\n", encoding="utf-8")

    class _FakeCfg:
        traces_dir = tmp_path

    monkeypatch.setattr(api_main, "AgentConfig", _FakeCfg)
    client = TestClient(api_main.app)

    assert client.get("/api/runs/bad.id!/stream").status_code == 400
    assert client.get("/api/runs/run_does_not_exist/stream").status_code == 404

    with client.stream("GET", f"/api/runs/{rid}/stream") as resp:
        assert resp.status_code == 200
        events = _parse_sse_events(resp.read().decode("utf-8"))
    assert len(events) == 1
    assert events[0]["event_type"] == "run_started"
    assert events[0]["run_id"] == rid


def test_run_context_reports_actors_attachments_and_semantic_layer(tmp_path: Path, monkeypatch):
    rid = "run_ctx_test_1"
    trace_file = tmp_path / f"{rid}.jsonl"
    metrics_file = tmp_path / "metrics.yaml"
    metrics_file.write_text("metrics:\n  revenue: SUM(price)\n", encoding="utf-8")

    lines = [
        _make_ev(
            rid,
            1,
            "run_started",
            {
                "question": "Top sellers?",
                "model": "test-model",
                "version": "agent-v1",
                "flags": {"enable_semantic_layer": True, "enable_critic": False, "enable_memory": False, "enable_clarification": True},
            },
        ),
        _make_ev(rid, 2, "tool_call_started", {"tool": "describe_schema", "tool_call_id": "c1"}),
        _make_ev(
            rid,
            3,
            "subagent_started",
            {"subagent": "sql_writer", "subagent_instance": "sql_writer #1", "tool_call_id": "t1"},
        ),
        _make_ev(
            rid,
            4,
            "schema_attached",
            {"subagent": "sql_writer", "subagent_instance": "sql_writer #1", "tables": ["orders"], "tool_call_id": "t1"},
        ),
        _make_ev(
            rid,
            5,
            "tool_call_started",
            {"tool": "run_sql", "tool_call_id": "s1", "subagent": "sql_writer", "subagent_instance": "sql_writer #1"},
            actor="sql_writer",
        ),
        _make_ev(
            rid,
            6,
            "sql_executed",
            {"ok": False, "tool_call_id": "s1", "sql": "SELECT bad"},
            actor="sql_writer",
        ),
        _make_ev(
            rid,
            7,
            "subagent_started",
            {"subagent": "sql_writer", "subagent_instance": "sql_writer #2", "tool_call_id": "t2"},
        ),
    ]
    trace_file.write_text("\n".join(e.model_dump_json() for e in lines) + "\n", encoding="utf-8")

    class _FakeCfg:
        traces_dir = tmp_path
        logs_dir = tmp_path
        metrics_path = metrics_file
        db_path = Path("data/olist.duckdb")

    monkeypatch.setattr(api_main, "AgentConfig", _FakeCfg)
    client = TestClient(api_main.app)

    assert client.get("/api/runs/bad.id!/context").status_code == 400
    assert client.get("/api/runs/run_missing/context").status_code == 404

    resp = client.get(f"/api/runs/{rid}/context")
    assert resp.status_code == 200
    body = resp.json()
    assert body["semantic_enabled"] is True
    assert "revenue: SUM(price)" in body["semantic_yaml"]
    assert body["subagent_attachments"][0]["mode"] == "selective"
    assert body["subagent_attachments"][0]["tables"] == ["orders"]
    assert body["subagent_attachments"][1]["mode"] == "fallback_all"
    assert len(body["subagent_attachments"][1]["tables"]) == len(body["available_tables"])
    assert "orders" in body["attached_schemas"]

    by_actor = {a["actor"]: {t["name"]: (t["count"], t["errors"]) for t in a["tools"]} for a in body["actors"]}
    assert by_actor["orchestrator"]["describe_schema"] == (1, 0)
    assert by_actor["orchestrator"]["task → sql_writer #1"] == (1, 0)
    assert by_actor["sql_writer #1"]["run_sql"] == (1, 1)


def test_eval_run_stream_flags_empty_answer_as_error(monkeypatch, tmp_path: Path):
    """An empty final answer (truncated reasoning) must persist as status=error, not done."""
    _isolate_eval_db(monkeypatch, tmp_path)

    def empty_stream_agent(question, cfg, *, thread_id, user_id, agent_bundle, run_id, **kw):
        yield _make_ev(run_id, 1, "run_started", {"question": question, "thread_id": thread_id, "model": cfg.model_name})
        warn = {"kind": "empty_final_answer", "actor": "orchestrator", "message": "Run finished without a final answer"}
        yield _make_ev(run_id, 2, "run_warning", warn)
        yield _make_ev(
            run_id,
            3,
            "run_finished",
            {"answer": "", "elapsed_ms": 900.0, "interrupted": False, "status": "empty_answer", "warnings": [warn]},
        )

    monkeypatch.setattr(api_main, "_get_bundle", lambda cfg: ("fake_agent", None, None))
    monkeypatch.setattr(api_main, "stream_agent", empty_stream_agent)

    client = TestClient(api_main.app)
    with client.stream("POST", "/api/evals/run/stream", json={"case_id": "olist-001", "preset": "fast"}) as resp:
        assert resp.status_code == 200
        events = _parse_sse_events(resp.read().decode("utf-8"))

    types = [e["type"] for e in events]
    assert "agent_warning" in types
    assert "eval_warning" in types
    run_id = next(e for e in events if e["type"] == "eval_started")["run_id"]
    row = eval_store.get_eval_run(run_id)
    assert row["status"] == "error"
    assert row["error_message"].startswith("EMPTY_ANSWER")
    assert any(str(p).startswith("WARNING empty_final_answer") for p in row["agent_progress"])
