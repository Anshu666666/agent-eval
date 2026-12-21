# 02 — FastAPI Endpoints, SSE Streaming & `evals.db`

All server logic lives in `api/main.py` (port `8000`).

## Background-Safe Live Run Hub (`_RUN_HUB`)

- `_RunStreamBuffer` stores two thread-safe lists protected by a `threading.Condition`:
  - `run_events`: serialized `RunEvent` JSON strings (exact same schema as `/api/chat/stream`).
  - `eval_events`: serialized eval UI events (`eval_started`, `gold_computed`, `agent_progress`, `agent_sql`, `judge_activity`, `eval_scores`, `eval_finished`, `eval_error`).
- Both `POST /api/chat/stream` and `POST /api/evals/run/stream` run `stream_agent(...)` in a **daemon thread** (`_chat_worker` / `_eval_worker`).
  - Disconnecting or refreshing the browser **never interrupts** the backend worker.
  - `_iter_buffer_sse` replays all past events from index `0`, then waits on `cond.wait(timeout=15.0)` emitting `: keep-alive\n\n` heartbeats until `done=True`.
  - Finished buffers are pruned after 30 min (`_RUN_HUB_TTL_SECONDS=1800`) or >200 finished buffers.
  - After eviction/restart, `GET /api/runs/{run_id}/stream` falls back to `traces/<run_id>.jsonl`.
- Responses set `Cache-Control: no-cache` and `X-Accel-Buffering: no`.

## Key Endpoints

### Health, Data & Traces
- `GET /api/health`, `GET /api/langfuse/status`, `GET /api/models`
- `GET /api/tables`, `GET /api/tables/{table_name}?limit=25`, `GET /api/tables/artifact/{table_file}`
- `GET /api/plots/{plot_file}`, `GET /api/assets/plotly.min.js`
- `GET /api/traces`, `GET /api/traces/{run_id}`, `GET /api/logs/{run_id}`
- `POST /api/tests/smoke` (runs `pytest tests/test_smoke.py -v`)

### Threads & Live Chat
- `GET /api/threads?user_id=...`
- `GET /api/threads/{thread_id}` — includes `is_live` and `live_run_id` when a run is active in `_RUN_HUB`
- `POST /api/threads/{thread_id}/restore` — `DeltaChannel`-safe checkpoint rewind
- `POST /api/history/clear` — clears chat threads, checkpoints, traces, logs (**does not touch `data/evals.db`**)
- `POST /api/chat/stream` — starts `_chat_worker`, streams `_iter_buffer_sse(buf, "run")`
- `GET /api/runs/{run_id}/stream` — replays past + tails live `RunEvent`s (400 invalid ID, 404 unknown)

### Evaluations & `data/evals.db`
- `GET /api/evals/cases?tier=&split=` — returns 100 cases enriched with `run_count`, `latest_run_id`, `latest_thread_id`, `latest_preset`, `latest_status`, `latest_is_live`, `latest_scores`, `latest_updated_at`, `latest_source`
- `POST /api/evals/run/stream` — starts `_eval_worker`, persists to `evals.db` (`running` -> incremental `gold`/`progress`/`judge` -> `done`|`error`), unpacks `list[Evaluation]` from `trajectory_efficiency`, emits structured `eval_error` on failure
- `GET /api/evals/runs?case_id=&limit=200` — run summaries (newest first, with `is_live`)
- `GET /api/evals/runs/{run_id}` — full saved record (with `is_live`)
- `GET /api/evals/runs/{run_id}/stream` — replays + tails active `eval_events` for mid-run `/evals` refresh reattach
- `DELETE /api/evals/runs/{run_id}` — deletes one eval record
- `POST /api/evals/history/clear` — clears `eval_runs` only

## `eval_runs` Schema (`evals/store.py`)
Indexed on `(case_id, created_at DESC)`. Stores compact summaries by value (`gold_rows_json` and each query's `rows` capped at 50 rows; `scores_json`, `judge_steps_json`, `agent_progress_json`, `final_answer`, `error_message`), referencing full event logs via `run_id` -> `traces/<run_id>.jsonl`.
