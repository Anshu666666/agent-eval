"""Tests for SQLite eval persistence (data/evals.db), eval live reattach, and background chat survival."""

from __future__ import annotations

import json
import threading
from pathlib import Path

from fastapi.testclient import TestClient

import api.main as api_main
import evals.store as eval_store
from agent.events import RunEvent


def _parse_sse(text: str) -> list[dict]:
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ")]


def _isolate_eval_db(monkeypatch, tmp_path: Path) -> Path:
    db_file = (tmp_path / "evals.db").resolve()
    monkeypatch.setattr(eval_store, "_resolve_db_path", lambda config=None, db_path=None: db_file)
    return db_file


def _ev(run_id: str, seq: int, event_type: str, payload: dict, actor: str = "orchestrator") -> RunEvent:
    return RunEvent(run_id=run_id, seq=seq, event_type=event_type, actor=actor, ns=[], payload=payload)


def test_eval_store_crud_and_multiple_runs_per_case(tmp_path: Path):
    db = tmp_path / "evals.db"
    eval_store.record_eval_run_start(
        run_id="run_a1",
        case_id="olist-001",
        tier="A",
        split="dev",
        preset="fast",
        model_name="m1",
        thread_id="t1",
        source="ui",
        db_path=db,
    )
    eval_store.update_eval_run_gold(
        run_id="run_a1",
        gold_sql="SELECT 1",
        gold_rows=[[1]],
        db_path=db,
    )
    eval_store.finish_eval_run(
        run_id="run_a1",
        status="done",
        latency_seconds=1.5,
        sql_count=1,
        tool_calls=2,
        scores=[{"name": "sql_execution_match", "value": 1.0, "comment": "ok"}],
        agent_sqls=[{"sql": "SELECT 1", "ok": True, "rows": [[1]]}],
        final_answer="Done 1",
        db_path=db,
    )
    eval_store.record_eval_run_start(
        run_id="run_a2",
        case_id="olist-001",
        tier="A",
        split="dev",
        preset="thorough",
        model_name="m1",
        thread_id="t2",
        source="cli",
        db_path=db,
    )
    eval_store.finish_eval_run(
        run_id="run_a2",
        status="error",
        error_message="429 rate limit",
        db_path=db,
    )

    runs = eval_store.list_eval_runs(case_id="olist-001", db_path=db)
    assert len(runs) == 2
    assert {r["run_id"] for r in runs} == {"run_a1", "run_a2"}

    summaries = eval_store.get_latest_eval_summaries_by_case(db_path=db)
    assert summaries["olist-001"]["run_count"] == 2
    assert summaries["olist-001"]["latest_run_id"] == "run_a2"
    assert summaries["olist-001"]["latest_status"] == "error"

    d1 = eval_store.get_eval_run("run_a1", db_path=db)
    assert d1 is not None
    assert d1["gold_sql"] == "SELECT 1"
    assert d1["final_answer"] == "Done 1"

    assert eval_store.delete_eval_run("run_a2", db_path=db) is True
    assert eval_store.delete_eval_run("run_a2", db_path=db) is False
    assert eval_store.clear_eval_runs(db_path=db) == 1
    assert eval_store.list_eval_runs(db_path=db) == []


def test_eval_persists_supports_reattach_and_enriches_cases(monkeypatch, tmp_path: Path):
    _isolate_eval_db(monkeypatch, tmp_path)
    reached_mid = threading.Event()
    release_end = threading.Event()
    captured: dict[str, str] = {}

    def fake_stream(question, cfg, *, thread_id, user_id, agent_bundle, run_id, **kw):
        captured["run_id"] = run_id
        yield _ev(run_id, 1, "run_started", {"question": question, "thread_id": thread_id})
        yield _ev(run_id, 2, "tool_call_started", {"tool": "run_sql"}, actor="sql_writer")
        reached_mid.set()
        assert release_end.wait(timeout=5.0)
        yield _ev(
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
        yield _ev(run_id, 4, "run_finished", {"answer": "All 8 statuses.", "elapsed_ms": 900.0, "interrupted": False})

    monkeypatch.setattr(api_main, "_get_bundle", lambda cfg: ("fake_agent", None, None))
    monkeypatch.setattr(api_main, "stream_agent", fake_stream)
    client = TestClient(api_main.app)

    holder: list[dict] = []

    def starter():
        with client.stream("POST", "/api/evals/run/stream", json={"case_id": "olist-001", "preset": "fast"}) as resp:
            assert resp.status_code == 200
            holder.extend(_parse_sse(resp.read().decode("utf-8")))

    t = threading.Thread(target=starter)
    t.start()
    assert reached_mid.wait(timeout=5.0)

    rid = captured["run_id"]
    mid_detail = client.get(f"/api/evals/runs/{rid}").json()
    assert mid_detail["status"] == "running"
    assert mid_detail["is_live"] is True
    assert mid_detail["gold_sql"] is not None

    # Simulate browser refresh mid-run: reattach via /api/evals/runs/{run_id}/stream
    reattached: list[dict] = []
    with client.stream("GET", f"/api/evals/runs/{rid}/stream") as resp:
        assert resp.status_code == 200
        for line in resp.iter_lines():
            if not line.startswith("data: "):
                continue
            ev = json.loads(line[6:])
            reattached.append(ev)
            if ev["type"] == "agent_progress":
                release_end.set()

    t.join(timeout=5.0)
    assert any(e["type"] == "eval_finished" for e in reattached)
    assert any(e["type"] == "eval_scores" for e in reattached)

    final_detail = client.get(f"/api/evals/runs/{rid}").json()
    assert final_detail["status"] == "done"
    assert final_detail["is_live"] is False
    assert final_detail["final_answer"] == "All 8 statuses."

    cases = client.get("/api/evals/cases").json()["cases"]
    c1 = next(c for c in cases if c["id"] == "olist-001")
    assert c1["run_count"] == 1
    assert c1["latest_status"] == "done"
    assert c1["latest_run_id"] == rid

    assert client.delete(f"/api/evals/runs/{rid}").status_code == 200
    assert client.get(f"/api/evals/runs/{rid}").status_code == 404


def test_chat_stream_keeps_running_in_background_and_reattaches(monkeypatch):
    started_ev = threading.Event()
    release_ev = threading.Event()
    finished_ev = threading.Event()
    captured: dict[str, str] = {}

    def fake_chat_agent(question, cfg, *, thread_id, user_id, resume_value, agent_bundle, run_id, **kw):
        captured["run_id"] = run_id
        captured["thread_id"] = thread_id
        yield _ev(run_id, 1, "run_started", {"question": question, "thread_id": thread_id, "model": cfg.model_name})
        started_ev.set()
        assert release_ev.wait(timeout=5.0)
        yield _ev(run_id, 2, "answer_chunk", {"text": "Background answer"})
        yield _ev(run_id, 3, "run_finished", {"answer": "Background answer", "elapsed_ms": 250.0, "interrupted": False})
        finished_ev.set()

    monkeypatch.setattr(api_main, "_get_bundle", lambda cfg: ("fake_agent", None, None))
    monkeypatch.setattr(api_main, "stream_agent", fake_chat_agent)
    client = TestClient(api_main.app)

    # First browser tab opens /api/chat/stream in its own thread (real HTTP disconnects immediately;
    # TestClient holds the context open until the generator returns, so run the first reader on a thread).
    first_events: list[dict] = []
    first_got_started = threading.Event()

    def first_tab():
        with client.stream(
            "POST",
            "/api/chat/stream",
            json={"question": "Hello?", "model_name": "nvidia/nemotron-3.5-lightning:free"},
        ) as resp:
            assert resp.status_code == 200
            for line in resp.iter_lines():
                if line.startswith("data: "):
                    first_events.append(json.loads(line[6:]))
                    first_got_started.set()
                    break  # Simulate page refresh / disconnect mid-run!

    t_first = threading.Thread(target=first_tab)
    t_first.start()

    assert started_ev.wait(timeout=5.0)
    assert first_got_started.wait(timeout=5.0)
    assert len(first_events) == 1
    rid = captured["run_id"]

    # Release backend worker while first client has disconnected; worker must still finish!
    release_ev.set()
    assert finished_ev.wait(timeout=5.0), "Background chat worker stopped when client disconnected"
    t_first.join(timeout=5.0)

    # Refreshed tab reconnects to /api/runs/{run_id}/stream and receives the full sequence
    with client.stream("GET", f"/api/runs/{rid}/stream") as resp:
        assert resp.status_code == 200
        replayed = _parse_sse(resp.read().decode("utf-8"))

    assert [e["seq"] for e in replayed] == [1, 2, 3]
    assert [e["event_type"] for e in replayed] == ["run_started", "answer_chunk", "run_finished"]
    assert replayed[-1]["payload"]["answer"] == "Background answer"


def test_local_runner_checkpoints_resumes_and_runs_in_parallel(monkeypatch, tmp_path: Path):
    import threading
    import time as _time
    import uuid as _uuid

    import pytest

    import evals.run_langfuse_eval as runner

    _isolate_eval_db(monkeypatch, tmp_path)
    results_dir = tmp_path / "results"
    monkeypatch.setattr(runner, "__file__", str(tmp_path / "run_langfuse_eval.py"))

    state = {"active": 0, "peak": 0, "calls": []}
    lock = threading.Lock()
    crash_on = {("olist-001", 2)}

    def fake_run_single_case(case, cfg, *, preset_name="fast", **_kw):
        trial = sum(1 for c in state["calls"] if c == case["id"]) + 1
        with lock:
            state["calls"].append(case["id"])
            state["active"] += 1
            state["peak"] = max(state["peak"], state["active"])
        try:
            _time.sleep(0.05)
            if (case["id"], trial) in crash_on:
                raise RuntimeError("simulated provider error")
            eval_store.record_eval_run_start(
                run_id=f"run_{_uuid.uuid4().hex[:12]}", case_id=case["id"], tier=case["tier"], split=case["split"],
                preset=preset_name, model_name=cfg.model_name, agent_version=cfg.version,
                thread_id="t", source="cli", config=cfg,
            )
            return {"run_id": f"run_{_uuid.uuid4().hex[:12]}", "answer": "ok", "sql_queries": [],
                    "interrupted": False, "elapsed_ms": 1000.0, "tool_calls": 0, "agent_progress": []}
        finally:
            with lock:
                state["active"] -= 1

    monkeypatch.setattr(runner, "run_single_case", fake_run_single_case)
    kw = dict(tiers={"A"}, split="dev", local_only=True, repeat=2)

    first = runner.run_experiment_preset("fast", workers=4, **kw)
    assert state["peak"] > 1, "workers=4 should run trials concurrently"
    ckpt = results_dir / first["checkpoint"]
    rows, meta = runner.load_trial_checkpoint(ckpt)
    assert meta["repeat"] == 2 and len(rows) == 40
    assert [r for r in rows if r["status"] == "crashed"] == [
        r for r in rows if (r["case_id"], r["trial"]) == ("olist-001", 2)
    ]

    crash_on.clear()
    state["calls"].clear()
    second = runner.run_experiment_preset("fast", workers=2, resume=str(ckpt), **kw)
    assert state["calls"] == ["olist-001"], "resume must only re-run the crashed trial"
    assert second["item_count"] == 40
    assert all(r["status"] != "crashed" for r in second["items"])
    assert (results_dir / f"{second['run_name']}.json").exists()

    with pytest.raises(ValueError, match="Checkpoint settings differ"):
        runner.run_experiment_preset("fast", resume=str(ckpt), tiers={"A"}, split="dev", local_only=True, repeat=3)


def test_local_runner_stops_after_consecutive_failures_and_resumes(monkeypatch, tmp_path: Path):
    """A provider cap makes every trial fail; the run must stop early, not burn the whole schedule."""
    import evals.run_langfuse_eval as runner

    _isolate_eval_db(monkeypatch, tmp_path)
    results_dir = tmp_path / "results"
    monkeypatch.setattr(runner, "__file__", str(tmp_path / "run_langfuse_eval.py"))
    calls: list[str] = []
    capped = {"on": True}

    def fake_run_single_case(case, cfg, *, preset_name="fast", **_kw):
        calls.append(case["id"])
        if capped["on"]:
            raise RuntimeError("429 free-models-per-day")
        return {"run_id": f"run_{len(calls):012d}", "answer": "ok", "sql_queries": [],
                "interrupted": False, "elapsed_ms": 1000.0, "tool_calls": 0, "agent_progress": []}

    monkeypatch.setattr(runner, "run_single_case", fake_run_single_case)
    kw = dict(tiers={"A"}, split="dev", local_only=True, repeat=1)

    first = runner.run_experiment_preset("fast", workers=1, max_consecutive_failures=3, **kw)
    assert first["stopped_early"] is True
    assert len(calls) == 3, "sequential run must stop right after the 3rd failure in a row"

    capped["on"] = False
    calls.clear()
    second = runner.run_experiment_preset(
        "fast", workers=1, resume=str(results_dir / first["checkpoint"]), **kw
    )
    assert second["stopped_early"] is False
    assert second["item_count"] == 20 and all(r["status"] != "crashed" for r in second["items"])
    assert len(calls) == 20, "the 3 crashed trials and the 17 never started are all run on resume"
