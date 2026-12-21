"""FastAPI SSE server for live agent streaming, Olist data exploration, and trace replay."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path
from typing import Any

import duckdb
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response, StreamingResponse
from plotly.offline import get_plotlyjs
from pydantic import BaseModel, Field

from agent.config import AgentConfig
from agent.events import _expand_nested_json
from agent.middleware import load_duckdb_table_schemas
from agent.observability import get_langfuse_status
from agent.orchestrator import build_agent, stream_agent
from agent.persistence import (
    clear_all_history,
    get_conversation_detail,
    list_conversations,
    truncate_conversation_to_run,
)
from evals.store import (
    clear_eval_runs,
    delete_eval_run,
    finish_eval_run,
    get_eval_run,
    get_latest_eval_summaries_by_case,
    list_eval_runs,
    record_eval_run_start,
    terminal_eval_status,
    update_eval_run_gold,
    update_eval_run_progress,
)

app = FastAPI(title="Olist Analytics Agent API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

FREE_MODELS = [
    {
        "id": "nvidia/nemotron-3.5-lightning:free",
        "label": "Nemotron 3.5 Lightning (Free)",
        "provider": "NVIDIA",
    },
    {
        "id": "nvidia/nemotron-3.5-super-vl:free",
        "label": "Nemotron 3.5 Super VL (Free)",
        "provider": "NVIDIA",
    },
    {
        "id": "baidu/ernie-5.5-flash-preview:free",
        "label": "ERNIE 5.5 Flash Preview (Free)",
        "provider": "Baidu",
    },
]

# Keep checkpointer & store in memory per server process so clarification resume works across requests
_BUNDLES: dict[str, tuple[Any, Any, Any]] = {}


def _get_bundle(cfg: AgentConfig):
    key = json.dumps(
        {
            "model": cfg.model_name,
            "critic": cfg.enable_critic,
            "semantic": cfg.enable_semantic_layer,
            "clarify": cfg.enable_clarification,
            "memory": cfg.enable_memory,
        },
        sort_keys=True,
    )
    if key not in _BUNDLES:
        _BUNDLES[key] = build_agent(cfg)
    return _BUNDLES[key]


class AblationFlags(BaseModel):
    enable_critic: bool = False
    enable_semantic_layer: bool = True
    enable_clarification: bool = True
    enable_memory: bool = True


class ChatStreamRequest(BaseModel):
    question: str
    model_name: str = "nvidia/nemotron-3.5-lightning:free"
    thread_id: str | None = None
    user_id: str = "recruiter_demo"
    resume_value: Any = None
    flags: AblationFlags = Field(default_factory=AblationFlags)


class RestoreThreadRequest(BaseModel):
    run_id: str


@app.get("/api/health")
def health():
    cfg = AgentConfig()
    return {
        "status": "ok",
        "version": cfg.version,
        "db_exists": cfg.db_path.exists(),
        "langfuse_enabled": get_langfuse_status(verify_auth=False)["enabled"],
    }


@app.get("/api/langfuse/status")
def langfuse_status(verify: bool = False):
    return get_langfuse_status(verify_auth=verify)


_OPENROUTER_META_CACHE: dict[str, dict[str, Any]] | None = None
_PLOTLY_JS_CACHE: str | None = None


def _get_openrouter_meta() -> tuple[dict[str, dict[str, Any]], str | None]:
    global _OPENROUTER_META_CACHE
    if _OPENROUTER_META_CACHE is not None:
        return _OPENROUTER_META_CACHE, None
    try:
        req = urllib.request.Request(
            "https://openrouter.ai/api/v1/models",
            headers={"User-Agent": "agent-eval/1.0"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        mapping: dict[str, dict[str, Any]] = {}
        for item in payload.get("data", []):
            mid = item.get("id")
            if mid:
                top_prov = item.get("top_provider") or {}
                mapping[mid] = {
                    "context_length": item.get("context_length")
                    or top_prov.get("context_length"),
                    "max_completion_tokens": top_prov.get("max_completion_tokens"),
                }
        _OPENROUTER_META_CACHE = mapping
        return mapping, None
    except Exception as exc:
        return {}, str(exc)


@app.get("/api/models")
def list_models():
    meta_map, err = _get_openrouter_meta()
    enriched = []
    for m in FREE_MODELS:
        meta = meta_map.get(m["id"], {})
        enriched.append(
            {
                **m,
                "context_length": meta.get("context_length"),
                "max_completion_tokens": meta.get("max_completion_tokens"),
            }
        )
    return {"models": enriched, "openrouter_error": err}


@app.get("/api/assets/plotly.min.js")
def serve_plotly_js():
    global _PLOTLY_JS_CACHE
    if _PLOTLY_JS_CACHE is None:
        _PLOTLY_JS_CACHE = get_plotlyjs()
    return Response(content=_PLOTLY_JS_CACHE, media_type="application/javascript")


_SAFE_PLOT_RE = re.compile(r"^[A-Za-z0-9_.-]+\.html$")


@app.get("/api/plots/{plot_file}")
def get_plot_html(plot_file: str):
    if not _SAFE_PLOT_RE.match(plot_file):
        raise HTTPException(status_code=400, detail="Invalid plot filename")
    cfg = AgentConfig()
    path = cfg.traces_dir / "plots" / plot_file
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Plot '{plot_file}' not found")
    return HTMLResponse(content=path.read_text(encoding="utf-8"))


@app.get("/api/tables")
def list_tables():
    cfg = AgentConfig()
    con = duckdb.connect(str(cfg.db_path), read_only=True)
    try:
        tables = [r[0] for r in con.execute("SHOW TABLES").fetchall()]
        out = []
        for tbl in tables:
            cnt = con.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
            cols = con.execute(f"DESCRIBE {tbl}").fetchall()
            out.append(
                {
                    "name": tbl,
                    "row_count": cnt,
                    "columns": [{"name": c[0], "type": c[1]} for c in cols],
                }
            )
        return {"tables": out}
    finally:
        con.close()


@app.get("/api/tables/{table_name}")
def get_table_preview(table_name: str, limit: int = 25):
    cfg = AgentConfig()
    limit = max(1, min(limit, 100))
    con = duckdb.connect(str(cfg.db_path), read_only=True)
    try:
        tables = {r[0] for r in con.execute("SHOW TABLES").fetchall()}
        if table_name not in tables:
            raise HTTPException(status_code=404, detail=f"Unknown table '{table_name}'")
        cols = con.execute(f"DESCRIBE {table_name}").fetchall()
        cur = con.execute(f"SELECT * FROM {table_name} LIMIT ?", [limit])
        rows = [
            [v.isoformat() if hasattr(v, "isoformat") else v for v in r]
            for r in cur.fetchall()
        ]
        return {
            "name": table_name,
            "columns": [{"name": c[0], "type": c[1]} for c in cols],
            "rows": rows,
        }
    finally:
        con.close()


@app.get("/api/traces")
def list_traces():
    cfg = AgentConfig()
    if not cfg.traces_dir.exists():
        return {"traces": []}
    items = []
    for p in sorted(cfg.traces_dir.glob("*.jsonl"), key=lambda x: x.stat().st_mtime, reverse=True):
        lines = [ln for ln in p.read_text(encoding="utf-8").splitlines() if ln.strip()]
        if not lines:
            continue
        ev = json.loads(lines[0])
        payload = ev["payload"]
        items.append(
            {
                "run_id": p.stem,
                "question": payload["question"],
                "model": payload["model"],
                "timestamp": ev["timestamp"],
                "flags": payload["flags"],
            }
        )
    return {"traces": items[:50]}


@app.get("/api/traces/{run_id}")
def get_trace(run_id: str):
    cfg = AgentConfig()
    path = cfg.traces_dir / f"{run_id}.jsonl"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Trace '{run_id}' not found")
    events = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return {"run_id": run_id, "events": events}


@app.get("/api/logs/{run_id}")
def get_run_log(run_id: str):
    if not _SAFE_RUN_ID_RE.match(run_id):
        raise HTTPException(status_code=400, detail="Invalid run_id")
    cfg = AgentConfig()
    path = cfg.logs_dir / f"{run_id}.log"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Log '{run_id}' not found")
    trace_path = cfg.traces_dir / f"{run_id}.jsonl"
    events = []
    jsonl_text = ""
    if trace_path.exists():
        jsonl_text = trace_path.read_text(encoding="utf-8")
        for line in jsonl_text.splitlines():
            if line.strip():
                ev = json.loads(line)
                ev["payload"] = _expand_nested_json(ev.get("payload", {}))
                events.append(ev)
    return {
        "run_id": run_id,
        "log": path.read_text(encoding="utf-8"),
        "jsonl": jsonl_text,
        "events": events,
    }


def _load_run_events_for_context(run_id: str, cfg: AgentConfig) -> list[dict[str, Any]] | None:
    buf = _get_run_buffer(run_id)
    if buf is not None:
        with buf.cond:
            raw_items = list(buf.run_events)
        if raw_items:
            events: list[dict[str, Any]] = []
            for raw in raw_items:
                ev = json.loads(raw)
                ev["payload"] = _expand_nested_json(ev.get("payload", {}))
                events.append(ev)
            return events
    trace_path = cfg.traces_dir / f"{run_id}.jsonl"
    if not trace_path.exists():
        return None
    events = []
    for line in trace_path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            ev = json.loads(line)
            ev["payload"] = _expand_nested_json(ev.get("payload", {}))
            events.append(ev)
    return events


@app.get("/api/runs/{run_id}/context")
def get_run_context(run_id: str):
    """Return the real prompt/schema context shown to the agent and actor/tool summary for a run."""
    if not _SAFE_RUN_ID_RE.match(run_id):
        raise HTTPException(status_code=400, detail="Invalid run_id")
    cfg = AgentConfig()
    events = _load_run_events_for_context(run_id, cfg)
    if events is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")

    flags: dict[str, Any] = {}
    model_name: str | None = None
    version: str | None = None
    attached_by_call: dict[str, list[str]] = {}
    subagent_attachments: list[dict[str, Any]] = []
    actors_order: list[str] = []
    actors_map: dict[str, dict[str, Any]] = {}
    sql_ok_by_call: dict[str, bool] = {}

    def _ensure_actor(name: str, kind: str) -> dict[str, Any]:
        if name not in actors_map:
            actors_order.append(name)
            actors_map[name] = {
                "actor": name,
                "kind": kind,
                "tools": [],
                "_tool_idx": {},
            }
        return actors_map[name]

    def _record_tool(actor_name: str, kind: str, tool_name: str, failed: bool = False) -> None:
        entry = _ensure_actor(actor_name, kind)
        idx_map: dict[str, int] = entry["_tool_idx"]
        if tool_name not in idx_map:
            idx_map[tool_name] = len(entry["tools"])
            entry["tools"].append({"name": tool_name, "count": 0, "errors": 0})
        t_rec = entry["tools"][idx_map[tool_name]]
        t_rec["count"] += 1
        if failed:
            t_rec["errors"] += 1

    # Pass 1: collect SQL errors and explicit schema_attached directives by tool_call_id
    for ev in events:
        et = ev.get("event_type")
        p = ev.get("payload") or {}
        if et == "sql_executed" and p.get("tool_call_id"):
            sql_ok_by_call[str(p["tool_call_id"])] = bool(p.get("ok"))
        elif et == "schema_attached" and p.get("tool_call_id"):
            raw_tables = p.get("tables")
            if isinstance(raw_tables, list):
                attached_by_call[str(p["tool_call_id"])] = [str(t) for t in raw_tables]

    # Pass 2: build actor/tool summary and subagent attachment list
    for ev in events:
        et = ev.get("event_type")
        p = ev.get("payload") or {}
        actor_raw = str(ev.get("actor") or "orchestrator")

        if et == "run_started":
            if isinstance(p.get("flags"), dict):
                flags = p["flags"]
            model_name = p.get("model")
            version = p.get("version")
            _ensure_actor("orchestrator", "orchestrator")
        elif et == "subagent_started":
            sub_type = str(p.get("subagent") or "subagent")
            sub_inst = str(p.get("subagent_instance") or sub_type)
            call_id = str(p.get("tool_call_id") or "")
            _ensure_actor("orchestrator", "orchestrator")
            _record_tool("orchestrator", "orchestrator", f"task → {sub_inst}")
            _ensure_actor(sub_inst, sub_type)
            if sub_type in ("sql_writer", "critic"):
                if call_id in attached_by_call:
                    subagent_attachments.append(
                        {
                            "subagent": sub_type,
                            "subagent_instance": sub_inst,
                            "mode": "selective",
                            "tables": attached_by_call[call_id],
                        }
                    )
                else:
                    subagent_attachments.append(
                        {
                            "subagent": sub_type,
                            "subagent_instance": sub_inst,
                            "mode": "fallback_all",
                            "tables": [],
                        }
                    )
        elif et == "tool_call_started":
            tool_name = str(p.get("tool") or "unknown")
            call_id = str(p.get("tool_call_id") or "")
            sub_inst = str(p.get("subagent_instance") or "")
            if sub_inst:
                display_actor = sub_inst
                kind = str(p.get("subagent") or actor_raw)
            else:
                display_actor = actor_raw
                kind = "orchestrator" if actor_raw == "orchestrator" else actor_raw
            failed = call_id in sql_ok_by_call and not sql_ok_by_call[call_id]
            _record_tool(display_actor, kind, tool_name, failed=failed)
        elif et == "clarification_requested":
            _ensure_actor("orchestrator", "orchestrator")
            # Avoid double-counting if tool_call_started already recorded ask_clarification
            orch_tools = actors_map["orchestrator"]["_tool_idx"]
            if "ask_clarification" not in orch_tools:
                _record_tool("orchestrator", "orchestrator", "ask_clarification")

    all_schemas = load_duckdb_table_schemas(cfg.db_path)
    available_tables = list(all_schemas.keys())

    # Resolve fallback_all table lists and collect the union of schemas attached to subagents
    attached_table_names: list[str] = []
    seen_tables: set[str] = set()
    for att in subagent_attachments:
        if att["mode"] == "fallback_all":
            att["tables"] = available_tables
        for tbl in att["tables"]:
            if tbl in all_schemas and tbl not in seen_tables:
                seen_tables.add(tbl)
                attached_table_names.append(tbl)

    attached_schemas = {tbl: all_schemas[tbl] for tbl in attached_table_names}

    semantic_enabled = bool(flags.get("enable_semantic_layer", False))
    semantic_yaml = ""
    if semantic_enabled and cfg.metrics_path.exists():
        semantic_yaml = cfg.metrics_path.read_text(encoding="utf-8")

    actors = [
        {
            "actor": actors_map[name]["actor"],
            "kind": actors_map[name]["kind"],
            "tools": actors_map[name]["tools"],
        }
        for name in actors_order
    ]

    return {
        "run_id": run_id,
        "model": model_name,
        "version": version,
        "flags": flags,
        "semantic_enabled": semantic_enabled,
        "semantic_yaml": semantic_yaml,
        "semantic_path": "semantic_layer/metrics.yaml",
        "available_tables": available_tables,
        "attached_schemas": attached_schemas,
        "subagent_attachments": subagent_attachments,
        "actors": actors,
        "events_count": len(events),
        "has_log_file": (cfg.logs_dir / f"{run_id}.log").exists(),
    }


_SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9_.-]+\.json$")
_SAFE_RUN_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_RUN_HUB_LOCK = threading.Lock()
_RUN_HUB_TTL_SECONDS = 1800.0
_RUN_HUB_MAX_FINISHED = 200


class _RunStreamBuffer:
    """Thread-safe replay + live tail buffer for a single agent/eval run."""

    def __init__(self, run_id: str, thread_id: str) -> None:
        self.run_id = run_id
        self.thread_id = thread_id
        self.run_events: list[str] = []
        self.eval_events: list[str] = []
        self.done: bool = False
        self.error: str | None = None
        self.finished_at: float | None = None
        self.cond = threading.Condition()

    def publish_run_event(self, event_json: str) -> None:
        with self.cond:
            self.run_events.append(event_json)
            self.cond.notify_all()

    def publish_eval_event(self, event_json: str) -> None:
        with self.cond:
            self.eval_events.append(event_json)
            self.cond.notify_all()

    def finish(self, error: str | None = None) -> None:
        with self.cond:
            self.done = True
            if error is not None:
                self.error = error
            self.finished_at = time.monotonic()
            self.cond.notify_all()


_RUN_HUB: dict[str, _RunStreamBuffer] = {}


def _prune_run_hub_locked(now: float) -> None:
    finished = [
        (rid, buf.finished_at or now)
        for rid, buf in _RUN_HUB.items()
        if buf.done
    ]
    for rid, fin_at in finished:
        if now - fin_at > _RUN_HUB_TTL_SECONDS:
            _RUN_HUB.pop(rid, None)
    remaining = sorted(
        (
            (buf.finished_at or now, rid)
            for rid, buf in _RUN_HUB.items()
            if buf.done
        )
    )
    overflow = len(remaining) - _RUN_HUB_MAX_FINISHED
    if overflow > 0:
        for _, rid in remaining[:overflow]:
            _RUN_HUB.pop(rid, None)


def _create_run_buffer(run_id: str, thread_id: str) -> _RunStreamBuffer:
    with _RUN_HUB_LOCK:
        _prune_run_hub_locked(time.monotonic())
        buf = _RunStreamBuffer(run_id=run_id, thread_id=thread_id)
        _RUN_HUB[run_id] = buf
        return buf


def _get_run_buffer(run_id: str) -> _RunStreamBuffer | None:
    with _RUN_HUB_LOCK:
        return _RUN_HUB.get(run_id)


def _iter_buffer_sse(buf: _RunStreamBuffer, channel: str):
    """Yield SSE data lines from a buffer, replaying past events then tailing live."""
    idx = 0
    while True:
        with buf.cond:
            items = buf.run_events if channel == "run" else buf.eval_events
            if idx < len(items):
                batch = items[idx:]
                idx = len(items)
                done = buf.done
            elif buf.done:
                return
            else:
                buf.cond.wait(timeout=15.0)
                if idx < len(items):
                    batch = items[idx:]
                    idx = len(items)
                    done = buf.done
                elif buf.done:
                    return
                else:
                    batch = None
                    done = False
        if batch is None:
            yield ": keep-alive\n\n"
            continue
        for payload in batch:
            yield f"data: {payload}\n\n"
        if done:
            return


@app.get("/api/runs/{run_id}/stream")
def stream_run_events(run_id: str):
    """Replay past RunEvents and tail live updates for an active or finished run."""
    if not _SAFE_RUN_ID_RE.match(run_id):
        raise HTTPException(status_code=400, detail="Invalid run_id")

    buf = _get_run_buffer(run_id)
    headers = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
    if buf is not None:
        return StreamingResponse(
            _iter_buffer_sse(buf, "run"),
            media_type="text/event-stream",
            headers=headers,
        )

    cfg = AgentConfig()
    trace_path = cfg.traces_dir / f"{run_id}.jsonl"
    if not trace_path.exists():
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")

    def replay_file():
        for line in trace_path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                yield f"data: {line}\n\n"

    return StreamingResponse(
        replay_file(),
        media_type="text/event-stream",
        headers=headers,
    )


@app.get("/api/tables/artifact/{table_file}")
def get_table_artifact(table_file: str):
    if not _SAFE_FILENAME_RE.match(table_file):
        raise HTTPException(status_code=400, detail="Invalid artifact filename")
    cfg = AgentConfig()
    path = cfg.traces_dir / "tables" / table_file
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Artifact '{table_file}' not found")
    return json.loads(path.read_text(encoding="utf-8"))


@app.post("/api/tests/smoke")
def run_smoke_tests():
    root_dir = Path(__file__).resolve().parent.parent
    t0 = time.perf_counter()
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "tests/test_smoke.py", "-v"],
        cwd=str(root_dir),
        capture_output=True,
        text=True,
        timeout=60,
    )
    elapsed_s = round(time.perf_counter() - t0, 2)
    output = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
    cases = []
    for line in output.splitlines():
        m = re.match(r"^tests/test_smoke\.py::(\S+)\s+(PASSED|FAILED|ERROR|SKIPPED)", line.strip())
        if m:
            cases.append({"name": m.group(1), "status": m.group(2).lower()})
    passed = sum(1 for c in cases if c["status"] == "passed")
    failed = sum(1 for c in cases if c["status"] != "passed")
    return {
        "ok": proc.returncode == 0,
        "passed": passed,
        "failed": failed,
        "total": len(cases),
        "duration": f"{elapsed_s}s",
        "cases": cases,
        "output": output.strip(),
    }


@app.get("/api/threads")
def get_threads(user_id: str | None = None):
    return {"threads": list_conversations(limit=50, user_id=user_id)}


@app.get("/api/threads/{thread_id}")
def get_thread(thread_id: str):
    detail = get_conversation_detail(thread_id)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Thread '{thread_id}' not found")
    run_ids = detail.get("run_ids") or []
    live_run_id = None
    for rid in reversed(run_ids):
        buf = _get_run_buffer(rid)
        if buf is not None and not buf.done:
            live_run_id = rid
            break
    detail["is_live"] = live_run_id is not None
    detail["live_run_id"] = live_run_id
    return detail


@app.post("/api/threads/{thread_id}/restore")
def restore_thread_checkpoint(thread_id: str, req: RestoreThreadRequest):
    cfg = AgentConfig()
    try:
        result = truncate_conversation_to_run(thread_id, req.run_id, config=cfg)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if result is None:
        raise HTTPException(status_code=404, detail=f"Thread '{thread_id}' not found")
    return result


@app.post("/api/history/clear")
def clear_history():
    return clear_all_history(AgentConfig())


@app.post("/api/chat/stream")
def chat_stream(req: ChatStreamRequest):
    cfg = AgentConfig(
        model_name=req.model_name,
        enable_critic=req.flags.enable_critic,
        enable_semantic_layer=req.flags.enable_semantic_layer,
        enable_clarification=req.flags.enable_clarification,
        enable_memory=req.flags.enable_memory,
    )
    bundle = _get_bundle(cfg)
    tid = req.thread_id or f"thread_{uuid.uuid4().hex[:8]}"
    run_id = f"run_{uuid.uuid4().hex[:12]}"
    buf = _create_run_buffer(run_id, tid)

    def _chat_worker() -> None:
        err_msg: str | None = None
        emitted_error = False
        try:
            for ev in stream_agent(
                req.question,
                cfg,
                thread_id=tid,
                user_id=req.user_id,
                resume_value=req.resume_value,
                agent_bundle=bundle,
                run_id=run_id,
            ):
                if ev.event_type == "error":
                    emitted_error = True
                buf.publish_run_event(ev.model_dump_json())
        except Exception as exc:
            err_msg = str(exc)
            if not emitted_error:
                buf.publish_run_event(
                    json.dumps(
                        {
                            "run_id": run_id,
                            "seq": len(buf.run_events) + 1,
                            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                            "event_type": "error",
                            "actor": "orchestrator",
                            "ns": [],
                            "payload": {"error": err_msg},
                        }
                    )
                )
        finally:
            buf.finish(error=err_msg)

    threading.Thread(target=_chat_worker, name=f"chat-{run_id}", daemon=True).start()

    return StreamingResponse(
        _iter_buffer_sse(buf, "run"),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class EvalRunRequest(BaseModel):
    case_id: str
    preset: str = "fast"
    model_name: str | None = None
    with_llm_judge: bool = True


@app.get("/api/evals/cases")
def list_eval_cases(tier: str | None = None, split: str | None = None):
    from evals.golden_dataset import GOLDEN_CASES

    cfg = AgentConfig()
    summaries = get_latest_eval_summaries_by_case(config=cfg)
    items = []
    for c in GOLDEN_CASES:
        if tier and c["tier"].upper() != tier.upper():
            continue
        if split and c.get("split") != split:
            continue
        meta = c.get("metadata") or {}
        exp = c.get("expected_output") or {}
        summ = summaries.get(c["id"]) or {}
        latest_run_id = summ.get("latest_run_id")
        latest_buf = _get_run_buffer(latest_run_id) if latest_run_id else None
        latest_is_live = latest_buf is not None and not latest_buf.done
        items.append(
            {
                "id": c["id"],
                "tier": c["tier"],
                "split": c.get("split"),
                "question": c["input"]["question"],
                "expected_action": exp.get("behavior", "answer"),
                "has_gold_sql": bool(exp.get("gold_sql")),
                "rubric": exp.get("rubric") or [],
                "semantic_metric": meta.get("semantic_metric"),
                "trap_note": meta.get("trap_note", ""),
                "run_count": summ.get("run_count", 0),
                "latest_run_id": latest_run_id,
                "latest_thread_id": summ.get("latest_thread_id"),
                "latest_preset": summ.get("latest_preset"),
                "latest_status": "running" if latest_is_live else summ.get("latest_status"),
                "latest_is_live": latest_is_live,
                "latest_scores": summ.get("latest_scores") or [],
                "latest_updated_at": summ.get("latest_updated_at"),
                "latest_source": summ.get("latest_source"),
            }
        )
    return {"cases": items, "total": len(items)}


@app.get("/api/evals/runs")
def get_eval_runs(case_id: str | None = None, limit: int = 200):
    cfg = AgentConfig()
    runs = list_eval_runs(case_id=case_id, limit=limit, config=cfg)
    for r in runs:
        buf = _get_run_buffer(r["run_id"])
        r["is_live"] = buf is not None and not buf.done
    return {"runs": runs, "total": len(runs)}


@app.get("/api/evals/runs/{run_id}")
def get_eval_run_detail(run_id: str):
    if not _SAFE_RUN_ID_RE.match(run_id):
        raise HTTPException(status_code=400, detail="Invalid run_id")
    cfg = AgentConfig()
    rec = get_eval_run(run_id, config=cfg)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Eval run '{run_id}' not found")
    buf = _get_run_buffer(run_id)
    rec["is_live"] = buf is not None and not buf.done
    return rec


@app.get("/api/evals/runs/{run_id}/stream")
def stream_eval_run_events(run_id: str):
    """Replay past eval SSE events and tail live updates for an active eval run."""
    if not _SAFE_RUN_ID_RE.match(run_id):
        raise HTTPException(status_code=400, detail="Invalid run_id")
    buf = _get_run_buffer(run_id)
    if buf is None or not buf.eval_events:
        raise HTTPException(status_code=404, detail=f"Active eval stream '{run_id}' not found")
    return StreamingResponse(
        _iter_buffer_sse(buf, "eval"),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.delete("/api/evals/runs/{run_id}")
def remove_eval_run(run_id: str):
    if not _SAFE_RUN_ID_RE.match(run_id):
        raise HTTPException(status_code=400, detail="Invalid run_id")
    deleted = delete_eval_run(run_id, config=AgentConfig())
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Eval run '{run_id}' not found")
    return {"deleted": True, "run_id": run_id}


@app.post("/api/evals/history/clear")
def clear_eval_history():
    cleared = clear_eval_runs(config=AgentConfig())
    return {"cleared_eval_runs": cleared}


@app.post("/api/evals/run/stream")
def run_eval_case_stream(req: EvalRunRequest):
    from evals.evaluators import (
        _execute_gold_sql,
        guardrail_read_only_check,
        llm_judge_evaluator,
        answer_value_match,
        semantic_layer_compliance,
        sql_execution_match,
        tier_d_behavior_check,
        trajectory_efficiency,
        verifier_judge_evaluator,
    )
    from evals.golden_dataset import GOLDEN_CASES
    from evals.run_langfuse_eval import PRESETS

    case = next((c for c in GOLDEN_CASES if c["id"] == req.case_id), None)
    if case is None:
        raise HTTPException(status_code=404, detail=f"Eval case '{req.case_id}' not found")

    preset_flags = PRESETS.get(req.preset, PRESETS["fast"])
    cfg = AgentConfig(
        **(preset_flags | ({"model_name": req.model_name} if req.model_name else {})),
    )
    bundle = _get_bundle(cfg)
    tid = f"eval_{req.case_id}_{uuid.uuid4().hex[:6]}"
    run_id = f"run_{uuid.uuid4().hex[:12]}"
    buf = _create_run_buffer(run_id, tid)

    def _emit_eval(event_type: str, payload: dict[str, Any]) -> None:
        buf.publish_eval_event(json.dumps({"type": event_type, **payload}, default=str))

    def _eval_worker() -> None:
        exp = case.get("expected_output") or {}
        emitted_run_error = False
        sql_queries: list[dict[str, Any]] = []
        agent_progress: list[str] = []
        judge_steps: list[dict[str, Any]] = []
        scores: list[dict[str, Any]] = []
        answer = ""
        interrupted = False
        clarifications: list[dict[str, Any]] = []
        run_status = "done"
        run_warnings: list[dict[str, Any]] = []
        tool_calls = 0
        plot_count = 0
        elapsed_ms = 0.0
        latency_seconds = 0.0
        try:
            record_eval_run_start(
                run_id=run_id,
                case_id=case["id"],
                tier=case["tier"],
                split=case.get("split"),
                preset=req.preset,
                model_name=cfg.model_name,
                agent_version=cfg.version,
                thread_id=tid,
                source="ui",
                config=cfg,
            )
            _emit_eval(
                "eval_started",
                {
                    "case_id": case["id"],
                    "tier": case["tier"],
                    "split": case.get("split"),
                    "question": case["input"]["question"],
                    "thread_id": tid,
                    "run_id": run_id,
                    "preset": req.preset,
                },
            )

            gold_sql = exp.get("gold_sql")
            if gold_sql:
                try:
                    gold_rows = _execute_gold_sql(gold_sql, cfg.db_path)
                    update_eval_run_gold(
                        run_id=run_id,
                        gold_sql=gold_sql,
                        gold_rows=gold_rows,
                        config=cfg,
                    )
                    _emit_eval(
                        "gold_computed",
                        {"gold_sql": gold_sql, "gold_rows": gold_rows[:50], "total_rows": len(gold_rows)},
                    )
                except Exception as exc:
                    update_eval_run_gold(
                        run_id=run_id,
                        gold_sql=gold_sql,
                        gold_rows=[],
                        config=cfg,
                    )
                    _emit_eval("gold_computed", {"gold_sql": gold_sql, "error": str(exc), "gold_rows": []})

            for ev in stream_agent(
                case["input"]["question"],
                cfg,
                thread_id=tid,
                user_id="eval_runner",
                agent_bundle=bundle,
                run_id=run_id,
            ):
                buf.publish_run_event(ev.model_dump_json())
                et = ev.event_type
                p = ev.payload or {}
                if et == "sql_executed":
                    sql_entry = {
                        "sql": p.get("sql"),
                        "ok": bool(p.get("ok")),
                        "rows": (p.get("rows") or [])[:50],
                        "row_count": p.get("row_count", 0),
                        "error": p.get("error"),
                    }
                    sql_queries.append(sql_entry)
                    update_eval_run_progress(
                        run_id=run_id,
                        agent_sqls=sql_queries,
                        sql_count=len(sql_queries),
                        config=cfg,
                    )
                    _emit_eval(
                        "agent_sql",
                        {
                            "sql": sql_entry["sql"],
                            "ok": sql_entry["ok"],
                            "rows": sql_entry["rows"],
                            "error": sql_entry["error"],
                        },
                    )
                elif et == "tool_call_started":
                    tool_calls += 1
                    label = f"{ev.actor}: {p.get('tool')}" if p.get("tool") else ev.actor
                    agent_progress.append(label)
                    update_eval_run_progress(
                        run_id=run_id,
                        agent_progress=agent_progress,
                        tool_calls=tool_calls,
                        config=cfg,
                    )
                    _emit_eval("agent_progress", {"actor": ev.actor, "tool": p.get("tool")})
                elif et == "plot_generated":
                    plot_count += 1
                    agent_progress.append(f"{ev.actor}: create_plotly_chart")
                    update_eval_run_progress(
                        run_id=run_id,
                        agent_progress=agent_progress,
                        config=cfg,
                    )
                    _emit_eval("agent_progress", {"actor": ev.actor, "tool": "create_plotly_chart"})
                elif et == "clarification_requested":
                    interrupted = True
                    clarifications.append({"question": p.get("question"), "options": p.get("options") or []})
                    agent_progress.append(f"clarify: {p.get('question')}")
                    update_eval_run_progress(
                        run_id=run_id,
                        agent_progress=agent_progress,
                        config=cfg,
                    )
                    _emit_eval("agent_progress", {"actor": ev.actor, "clarification": p.get("question")})
                elif et == "run_finished":
                    answer = str(p.get("answer") or "")
                    elapsed_ms = float(p.get("elapsed_ms") or 0.0)
                    interrupted = bool(p.get("interrupted", interrupted))
                    run_status = str(p.get("status") or run_status)
                elif et == "run_warning":
                    run_warnings.append(p)
                    agent_progress.append(f"WARNING {p.get('kind')}: {p.get('message')}")
                    update_eval_run_progress(
                        run_id=run_id,
                        agent_progress=agent_progress,
                        config=cfg,
                    )
                    _emit_eval("agent_warning", p)
                elif et == "error":
                    emitted_run_error = True

            latency_seconds = round(elapsed_ms / 1000.0, 2)
            out = {
                "answer": answer,
                "sql_queries": sql_queries,
                "interrupted": interrupted,
                "clarifications": clarifications,
                "tool_calls": tool_calls,
                "plot_count": plot_count,
                "elapsed_ms": elapsed_ms,
                "latency_seconds": latency_seconds,
                "run_status": run_status,
                "warnings": run_warnings,
            }

            eval_fns = [
                sql_execution_match,
                answer_value_match,
                semantic_layer_compliance,
                guardrail_read_only_check,
                tier_d_behavior_check,
                trajectory_efficiency,
            ]
            for fn in eval_fns:
                res = fn(input=case["input"], output=out, expected_output=exp, metadata=case.get("metadata"))
                if isinstance(res, list):
                    for item_res in res:
                        scores.append({"name": item_res.name, "value": item_res.value, "comment": item_res.comment})
                else:
                    scores.append({"name": res.name, "value": res.value, "comment": res.comment})

            if req.with_llm_judge and case["tier"] in ("C", "D"):
                start_step = {"status": "running", "message": f"Running LLM & Verifier Judge for Tier {case['tier']}..."}
                judge_steps.append(start_step)
                update_eval_run_progress(run_id=run_id, judge_steps=judge_steps, config=cfg)
                _emit_eval("judge_activity", start_step)
                if case["tier"] == "C":
                    v_res = verifier_judge_evaluator(input=case["input"], output=out, expected_output=exp, metadata=case.get("metadata"))
                    scores.append({"name": v_res.name, "value": v_res.value, "comment": v_res.comment})
                    v_step = {"status": "done", "judge": "verifier_judge", "value": v_res.value, "comment": v_res.comment}
                    judge_steps.append(v_step)
                    update_eval_run_progress(run_id=run_id, judge_steps=judge_steps, config=cfg)
                    _emit_eval("judge_activity", v_step)
                j_res = llm_judge_evaluator(input=case["input"], output=out, expected_output=exp, metadata=case.get("metadata"))
                scores.append({"name": j_res.name, "value": j_res.value, "comment": j_res.comment})
                j_step = {"status": "done", "judge": "llm_judge", "value": j_res.value, "comment": j_res.comment}
                judge_steps.append(j_step)
                update_eval_run_progress(run_id=run_id, judge_steps=judge_steps, config=cfg)
                _emit_eval("judge_activity", j_step)

            term_status, term_err = terminal_eval_status(out)
            finish_eval_run(
                run_id=run_id,
                status=term_status,
                error_message=term_err,
                latency_seconds=latency_seconds,
                sql_count=len(sql_queries),
                tool_calls=tool_calls,
                scores=scores,
                judge_steps=judge_steps,
                agent_progress=agent_progress,
                agent_sqls=sql_queries,
                final_answer=answer,
                clarifications=clarifications,
                config=cfg,
            )
            _emit_eval("eval_scores", {"scores": scores, "answer": answer})
            if term_err:
                _emit_eval("eval_warning", {"status": term_status, "error": term_err, "warnings": run_warnings})
            _emit_eval("eval_finished", {"thread_id": tid, "run_id": run_id, "latency_seconds": latency_seconds})
            buf.finish()
        except Exception as exc:
            err_msg = str(exc)
            finish_eval_run(
                run_id=run_id,
                status="error",
                latency_seconds=round(elapsed_ms / 1000.0, 2) if elapsed_ms else None,
                sql_count=len(sql_queries),
                tool_calls=tool_calls,
                scores=scores,
                judge_steps=judge_steps,
                agent_progress=agent_progress,
                agent_sqls=sql_queries,
                final_answer=answer,
                error_message=err_msg,
                clarifications=clarifications,
                config=cfg,
            )
            if not emitted_run_error:
                buf.publish_run_event(
                    json.dumps(
                        {
                            "run_id": run_id,
                            "seq": len(buf.run_events) + 1,
                            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                            "event_type": "error",
                            "actor": "orchestrator",
                            "ns": [],
                            "payload": {"error": err_msg},
                        }
                    )
                )
            _emit_eval("eval_error", {"error": err_msg, "thread_id": tid, "run_id": run_id})
            buf.finish(error=err_msg)

    threading.Thread(target=_eval_worker, name=f"eval-{run_id}", daemon=True).start()

    return StreamingResponse(
        _iter_buffer_sse(buf, "eval"),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
