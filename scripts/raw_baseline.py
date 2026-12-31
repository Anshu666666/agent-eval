r"""Raw-API baseline: the same model and the same business context, without the DeepAgents framework.

One plain chat-completions loop with a single `run_sql` tool (read-only, same guardrail, same 200-row
cap as the agent's tool). The system prompt carries the same semantic layer (metrics.yaml) and the
schemas of every table, which is what the agent's sql_writer receives. No orchestrator, no subagents,
no hand-off: the model that writes the answer sees every result row it queried.

    .\venv\Scripts\python.exe -m scripts.raw_baseline olist-019 olist-001 --trials 3

Graded with the same deterministic graders as the benchmark (sql_execution_match, answer_value_match).
Output: reports/raw_baseline/<timestamp>.json. Dev cases only (never tune on test).
"""
from __future__ import annotations

import argparse
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import duckdb
from dotenv import load_dotenv
from openai import OpenAI

from agent.config import AgentConfig
from agent.guardrails import validate_read_only_sql
from agent.middleware import load_duckdb_table_schemas
from evals.evaluators import answer_value_match, sql_execution_match
from evals.golden_dataset import GOLDEN_CASES

MAX_STEPS = 10
TOOLS = [{
    "type": "function",
    "function": {
        "name": "run_sql",
        "description": "Run one read-only DuckDB SELECT query and return its columns and up to 200 rows.",
        "parameters": {"type": "object", "properties": {"sql": {"type": "string"}}, "required": ["sql"]},
    },
}]


def system_prompt(cfg: AgentConfig) -> str:
    semantic = cfg.metrics_path.read_text(encoding="utf-8")
    schemas = load_duckdb_table_schemas(cfg.db_path)
    return (
        "You are a data analyst answering questions about a DuckDB database with read-only access.\n"
        "Use the run_sql tool to query the data. Write clean SQL; avoid join fan-out (pre-aggregate child "
        "tables by their parent key before joining) and apply the business rules below exactly.\n"
        "When you have the result, write a concise final answer in Markdown. Every number in the answer must "
        "be copied from a tool result, digit for digit (rounding to 2 decimals is fine).\n\n"
        "## Semantic layer (metrics.yaml, mandatory business rules)\n"
        f"```yaml\n{semantic.strip()}\n```\n\n"
        "## Table schemas\n"
        f"```json\n{json.dumps(schemas, indent=1)}\n```"
    )


def run_sql(sql: str, cfg: AgentConfig) -> dict:
    ok, msg = validate_read_only_sql(sql)
    if not ok:
        return {"ok": False, "sql": sql, "error": msg, "rows": [], "row_count": 0}
    con = duckdb.connect(str(cfg.db_path), read_only=True)
    try:
        cur = con.execute(sql)
        cols = [d[0] for d in cur.description]
        rows = [[v if isinstance(v, (int, float, str, type(None))) else str(v) for v in r]
                for r in cur.fetchmany(cfg.max_sql_rows)]
        return {"ok": True, "sql": sql, "columns": cols, "rows": rows, "row_count": len(rows),
                "table_name": f"q{int(time.time() * 1000) % 100000}"}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "sql": sql, "error": str(exc)[:500], "rows": [], "row_count": 0}
    finally:
        con.close()


def run_case(client: OpenAI, cfg: AgentConfig, sys_prompt: str, question: str) -> dict:
    messages = [{"role": "system", "content": sys_prompt}, {"role": "user", "content": question}]
    queries: list[dict] = []
    t0 = time.perf_counter()
    for step in range(MAX_STEPS):
        resp = client.chat.completions.create(model=cfg.model_name, messages=messages, tools=TOOLS,
                                              temperature=cfg.temperature, max_tokens=cfg.max_tokens,
                                              timeout=300)
        msg = resp.choices[0].message
        calls = msg.tool_calls or []
        messages.append({"role": "assistant", "content": msg.content or "",
                         **({"tool_calls": [c.model_dump() for c in calls]} if calls else {})})
        if not calls:
            return {"answer": msg.content or "", "sql_queries": queries, "steps": step + 1,
                    "latency_s": round(time.perf_counter() - t0, 1)}
        for c in calls:
            try:
                sql = json.loads(c.function.arguments or "{}").get("sql", "")
            except json.JSONDecodeError:
                sql = ""
            res = run_sql(sql, cfg)
            queries.append(res)
            print(f"    sql #{len(queries)} {'ok' if res['ok'] else 'FAILED'}, {res['row_count']} rows", flush=True)
            messages.append({"role": "tool", "tool_call_id": c.id, "content": json.dumps(
                {k: res.get(k) for k in ("ok", "columns", "rows", "row_count", "error")}, default=str)})
    return {"answer": "", "sql_queries": queries, "steps": MAX_STEPS, "latency_s": round(time.perf_counter() - t0, 1),
            "note": "step limit"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cases", nargs="+")
    ap.add_argument("--trials", type=int, default=3)
    args = ap.parse_args()
    load_dotenv()
    cfg = AgentConfig()
    client = OpenAI(api_key=os.environ["OPENROUTER_API_KEY"],
                    base_url=os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"))
    sys_prompt = system_prompt(cfg)
    cases = {c["id"]: c for c in GOLDEN_CASES}
    out = {"model": cfg.model_name, "system_prompt_chars": len(sys_prompt), "trials": []}
    for cid in args.cases:
        case = cases[cid]
        assert case.get("split") == "dev", f"{cid} is not a dev case"
        q = case["input"] if isinstance(case["input"], str) else case["input"].get("question")
        for t in range(1, args.trials + 1):
            print(f"[{cid} t{t}] {q[:70]}", flush=True)
            try:
                r = run_case(client, cfg, sys_prompt, q)
            except Exception as exc:  # noqa: BLE001
                print(f"  CRASHED: {str(exc)[:200]}", flush=True)
                out["trials"].append({"case_id": cid, "trial": t, "crashed": str(exc)[:300]})
                continue
            kw = dict(input=case["input"], output=r, expected_output=case["expected_output"], metadata=case.get("metadata"))
            ex, av = sql_execution_match(**kw), answer_value_match(**kw)
            print(f"  done in {r['latency_s']}s, {len(r['sql_queries'])} sql | exec={ex.value} value={av.value} | {av.comment[:90]}", flush=True)
            out["trials"].append({"case_id": cid, "trial": t, **r, "sql_execution_match": ex.value,
                                  "answer_value_match": av.value, "exec_comment": ex.comment, "value_comment": av.comment})
    d = Path("reports/raw_baseline"); d.mkdir(parents=True, exist_ok=True)
    f = d / f"{datetime.now(timezone.utc):%Y%m%d-%H%M%S}.json"
    f.write_text(json.dumps(out, indent=2, default=str), encoding="utf-8")
    print(f"-> {f}")


if __name__ == "__main__":
    main()
