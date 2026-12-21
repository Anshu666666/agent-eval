# CLAUDE.md — EvalLens (`agent-v1`)

EvalLens is a **Text-to-SQL & Visual Analytics Agent** (DeepAgents + LangGraph + read-only DuckDB over Olist ~100k orders) paired with a **rigorous evaluation harness, statistical judge calibration, Langfuse v5 tracing, and a Next.js 16.5 Evaluation Playground**.

> **Context budget rule:** Do **not** load `docs/archive/*` or `docs/bundles/*` wholesale. Read only the focused module doc you need below (see `docs/README.md` for the full folder map).

## Context Routing (read only what matches your task)

| Task area | Read first |
|---|---|
| Agent, subagents, tools, prompts, guardrails, DBs | `docs/context/01_agent_architecture.md` |
| FastAPI endpoints, SSE streaming, background workers, `evals.db` | `docs/context/02_api_and_streaming.md` |
| Benchmark (110 cases + TPC-H), evaluators, calibration, Langfuse CLI | `docs/context/03_eval_harness.md` |
| Next.js playground, `/chat` reattach, tabbed `/evals` UI | `docs/context/04_frontend_playground.md` |
| Current findings, known bugs, remaining roadmap | `docs/context/05_status_and_roadmap.md` |
| How to debug why an agent case failed (context + traces) | `docs/context/06_debugging_playbook.md` |
| Full historical reference (only if explicitly needed) | `docs/archive/PROJECT_CONTEXT.md`, `docs/archive/ARCHITECTURE_AND_CHANGELOG.md`, `docs/archive/BENCHMARK_QUESTIONS.md`, `reports/failure_taxonomy.md` |

## Commands

```powershell
# Tests (all offline/deterministic)
.\venv\Scripts\pytest.exe -v

# Backend API (port 8000)
.\venv\Scripts\uvicorn.exe api.main:app --reload --port 8000

# Frontend playground (port 3000)
cd playground; npm run dev
cd playground; npm run build

# Evals CLI (default: preset=fast, split=dev; logs to data/evals.db + Langfuse)
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --case-id olist-017
.\venv\Scripts\python.exe -m evals.run_langfuse_eval --preset fast --split dev --local-only

# Refresh AST knowledge graph after code edits (no LLM cost)
graphify update .
```

## Non-Negotiable Invariants

1. **Read-only DB:** All agent/eval queries execute via `duckdb.connect(..., read_only=True)` and `validate_read_only_sql`.
2. **Semantic layer always ON:** Keep `enable_semantic_layer=True` across all presets (`fast`, `balanced`, `thorough`). `thorough` toggles `enable_critic=True`. Default eval preset is `fast`.
3. **Never tune on `test`:** `questions.jsonl` is split 50 `dev` / 60 `test` (incl. fresh held-out `olist-101`..`110`). Error analysis and prompt fixes use `dev` only. Never quote benchmark questions in prompts or `metrics.yaml` (leak test enforces this).
4. **No Jev / `jevals`:** Removed permanently. Keep Langfuse v5 tracing/datasets intact.
5. **Separate persistence:** Chat history lives in `data/conversations.db`; eval history lives in `data/evals.db` so `POST /api/history/clear` never wipes benchmark results.
6. **Background-safe streaming:** Both `/api/chat/stream` and `/api/evals/run/stream` execute in daemon threads publishing to `_RUN_HUB` so browser refreshes never interrupt runs and clients reattach seamlessly via SSE replay + live tail.
7. **Evidence over claims:** Never claim an improvement without running tests/evals and reporting exact numbers.
8. **Code navigation:** When `graphify-out/graph.json` exists, prefer `graphify def/callers/callees/outline/query` before broad grep (see `.agents/rules/graphify.md`).
