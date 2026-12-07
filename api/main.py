"""FastAPI SSE server for live agent streaming, Olist data exploration, and trace replay."""

from __future__ import annotations

import json
import re
import subprocess
import sys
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
from agent.observability import get_langfuse_status
from agent.orchestrator import build_agent, stream_agent
from agent.persistence import (
    clear_all_history,
    get_conversation_detail,
    list_conversations,
    truncate_conversation_to_run,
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


_SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9_.-]+\.json$")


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

    def event_generator():
        for ev in stream_agent(
            req.question,
            cfg,
            thread_id=tid,
            user_id=req.user_id,
            resume_value=req.resume_value,
            agent_bundle=bundle,
            run_id=run_id,
        ):
            yield f"data: {ev.model_dump_json()}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


class EvalRunRequest(BaseModel):
    case_id: str
    preset: str = "fast"
    model_name: str | None = None
    with_llm_judge: bool = True


@app.get("/api/evals/cases")
def list_eval_cases(tier: str | None = None, split: str | None = None):
    from evals.golden_dataset import GOLDEN_CASES

    items = []
    for c in GOLDEN_CASES:
        if tier and c["tier"].upper() != tier.upper():
            continue
        if split and c.get("split") != split:
            continue
        meta = c.get("metadata") or {}
        exp = c.get("expected_output") or {}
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
            }
        )
    return {"cases": items, "total": len(items)}


@app.post("/api/evals/run/stream")
def run_eval_case_stream(req: EvalRunRequest):
    from evals.evaluators import (
        _execute_gold_sql,
        guardrail_read_only_check,
        llm_judge_evaluator,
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

    def sse(event_type: str, payload: dict[str, Any]) -> str:
        return f"data: {json.dumps({'type': event_type, **payload}, default=str)}\n\n"

    def event_generator():
        exp = case.get("expected_output") or {}
        yield sse(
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
                yield sse(
                    "gold_computed",
                    {"gold_sql": gold_sql, "gold_rows": gold_rows[:50], "total_rows": len(gold_rows)},
                )
            except Exception as exc:
                yield sse("gold_computed", {"gold_sql": gold_sql, "error": str(exc), "gold_rows": []})

        sql_queries: list[dict[str, Any]] = []
        answer = ""
        interrupted = False
        tool_calls = 0
        latency = 0.0

        for ev in stream_agent(
            case["input"]["question"],
            cfg,
            thread_id=tid,
            user_id="eval_runner",
            agent_bundle=bundle,
            run_id=run_id,
        ):
            et = ev.event_type
            p = ev.payload or {}
            if et == "sql_executed":
                sql_queries.append(
                    {
                        "sql": p.get("sql"),
                        "ok": bool(p.get("ok")),
                        "rows": p.get("rows") or [],
                        "row_count": p.get("row_count", 0),
                        "error": p.get("error"),
                    }
                )
                yield sse("agent_sql", {"sql": p.get("sql"), "ok": bool(p.get("ok")), "rows": (p.get("rows") or [])[:50], "error": p.get("error")})
            elif et == "tool_call_started":
                tool_calls += 1
                yield sse("agent_progress", {"actor": ev.actor, "tool": p.get("tool")})
            elif et == "clarification_requested":
                interrupted = True
                yield sse("agent_progress", {"actor": ev.actor, "clarification": p.get("question")})
            elif et == "run_finished":
                answer = str(p.get("answer") or "")
                latency = float(p.get("latency_seconds") or 0.0)
                interrupted = bool(p.get("interrupted", interrupted))

        out = {
            "answer": answer,
            "sql_queries": sql_queries,
            "interrupted": interrupted,
            "tool_calls": tool_calls,
            "latency_seconds": latency,
        }

        eval_fns = [
            sql_execution_match,
            semantic_layer_compliance,
            guardrail_read_only_check,
            tier_d_behavior_check,
            trajectory_efficiency,
        ]
        scores = []
        for fn in eval_fns:
            res = fn(input=case["input"], output=out, expected_output=exp, metadata=case.get("metadata"))
            scores.append({"name": res.name, "value": res.value, "comment": res.comment})

        if req.with_llm_judge and case["tier"] in ("C", "D"):
            yield sse("judge_activity", {"status": "running", "message": f"Running LLM & Verifier Judge for Tier {case['tier']}..."})
            if case["tier"] == "C":
                v_res = verifier_judge_evaluator(input=case["input"], output=out, expected_output=exp, metadata=case.get("metadata"))
                scores.append({"name": v_res.name, "value": v_res.value, "comment": v_res.comment})
                yield sse("judge_activity", {"status": "done", "judge": "verifier_judge", "value": v_res.value, "comment": v_res.comment})
            j_res = llm_judge_evaluator(input=case["input"], output=out, expected_output=exp, metadata=case.get("metadata"))
            scores.append({"name": j_res.name, "value": j_res.value, "comment": j_res.comment})
            yield sse("judge_activity", {"status": "done", "judge": "llm_judge", "value": j_res.value, "comment": j_res.comment})

        yield sse("eval_scores", {"scores": scores, "answer": answer})
        yield sse("eval_finished", {"thread_id": tid, "run_id": run_id, "latency_seconds": latency})

    return StreamingResponse(event_generator(), media_type="text/event-stream")
