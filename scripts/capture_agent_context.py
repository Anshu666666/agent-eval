r"""Record every prompt the model receives during one real agent run (context audit).

Runs one benchmark question through the normal DeepAgents agent with the R3/R4 settings and writes,
for each model call, which agent made it and exactly what the model was sent: the system prompt (and
whether it contains the semantic layer and the attached table schemas) and the other messages.

    .\venv\Scripts\python.exe -m scripts.capture_agent_context olist-019

Output: reports/context_audit/<case>_<run_id>.json. Uses a few LLM calls (one agent run).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from langchain_core.callbacks import BaseCallbackHandler

import agent.orchestrator as orch
from agent.config import AgentConfig
from evals.golden_dataset import GOLDEN_CASES

OUT_DIR = Path("reports/context_audit")


class _Capture(BaseCallbackHandler):
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def on_chat_model_start(self, serialized, messages, *, metadata=None, **kwargs):  # noqa: ANN001
        msgs = messages[0] if messages else []
        system = "\n".join(str(m.content) for m in msgs if m.type == "system")
        self.calls.append({
            "n": len(self.calls) + 1,
            "agent": (metadata or {}).get("lc_agent_name") or "orchestrator",
            "system_chars": len(system),
            "has_semantic_layer": "metrics.yaml" in system or "Semantic Layer" in system,
            "has_attached_schemas": "Attached Table Schemas" in system,
            "has_table_list": "Available DuckDB Tables" in system,
            "system_prompt": system,
            "messages": [{"type": m.type, "content": str(m.content)[:4000],
                          "tool_calls": getattr(m, "tool_calls", None) or None} for m in msgs if m.type != "system"],
        })


def main() -> None:
    case_id = sys.argv[1] if len(sys.argv) > 1 else "olist-019"
    case = {c["id"]: c for c in GOLDEN_CASES}[case_id]
    question = case["input"] if isinstance(case["input"], str) else case["input"].get("question")
    cap = _Capture()
    real_build = orch.build_chat_model

    def _build_with_capture(cfg):  # noqa: ANN001
        model = real_build(cfg)
        return model.model_copy(update={"callbacks": [cap]})

    orch.build_chat_model = _build_with_capture
    cfg = AgentConfig(write_guard=True, cite_result_values=True, max_sql_calls=40, max_run_seconds=600)
    events = list(orch.stream_agent(question, cfg))
    fin = [e for e in events if e.event_type == "run_finished"][-1].payload
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out = OUT_DIR / f"{case_id}_{fin.get('run_id', 'run')}.json"
    out.write_text(json.dumps({"case_id": case_id, "question": question, "status": fin.get("status"),
                               "answer": fin.get("answer"), "calls": cap.calls}, indent=2, default=str),
                   encoding="utf-8")
    print(f"{len(cap.calls)} model calls -> {out}")
    for c in cap.calls:
        print(f"  #{c['n']:>2} {c['agent']:<12} system={c['system_chars']:>6} chars  semantic={c['has_semantic_layer']}"
              f"  schemas={c['has_attached_schemas']}  tables={c['has_table_list']}  msgs={len(c['messages'])}")


if __name__ == "__main__":
    main()
