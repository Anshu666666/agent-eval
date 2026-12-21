# 06 — Behavioral Root-Cause Debugging Playbook

When a benchmark case fails (`sql_execution_match = 0.0`, `semantic_layer_compliance = 0.0`, or `tier_d_behavior = 0.0`), **do not jump straight to patching SQL**. Always diagnose *why the agent behaved that way* and *whether it had the right context*.

## Step-by-Step Procedure

### 1. Find the `run_id` and saved scores in `data/evals.db`
```powershell
.\venv\Scripts\python.exe -c "import evals.store as s; [print(r['case_id'], r['run_id'], r['scores']) for r in s.list_eval_runs(limit=10)]"
```
To inspect the saved gold vs. agent SQL & rows for one run:
```powershell
.\venv\Scripts\python.exe -c "import json, evals.store as s; r = s.get_eval_run('<RUN_ID>'); print('GOLD:', r['gold_sql']); print('AGENT:', json.dumps(r['agent_sqls'], indent=2))"
```

### 2. Read the actual raw trace (`traces/<run_id>.jsonl`)
Read the file directly and inspect these events in sequence:
1. `run_started` — confirms `question`, `model`, and exact ablation `flags` (`enable_critic`, `enable_semantic_layer`, `enable_clarification`, `enable_memory`).
2. `tool_call_started` / `tool_call_finished` (orchestrator) — did it inspect the right tables via `describe_schema` / `profile_column`, or pass malformed args (e.g., `"None"` as a string)?
3. **`subagent_started`** — **CRITICAL.** Read the exact `description` the orchestrator sent to `sql_writer`. Did it include `[TABLES: ...]`? Did it accidentally **prescribe a broken `JOIN` or wrong `WHERE` filter**?
4. `schema_attached` — confirms whether selective attachment worked or fell back to all tables.
5. `sql_executed` (inside `sql_writer`) — compare the SQL actually executed against the orchestrator's brief and against `gold_sql` / `gold_rows`.
6. `subagent_finished` & `answer_chunk` — check whether the agent misquoted its own SQL, fabricated/truncated rows (`...`), or dropped a caveat in synthesis.

### 3. Audit the *actual context* the agent saw
Cross-check the trace against the exact files that built the prompt (see `docs/context/01_agent_architecture.md` for the Knowledge & Tool Matrix):
- `semantic_layer/metrics.yaml` — is the metric, table grain, PK uniqueness, fan-out warning, status-filter rule, or clarification rule actually stated?
- `agent/middleware.py` — what did `SemanticContextMiddleware` / `SchemaAttachmentMiddleware` / `SubagentSchemaMiddleware` inject? Was `metrics.yaml` duplicated or missing cardinality info?
- `agent/orchestrator.py` — did the orchestrator prompt contradict itself or encourage micromanaging SQL / skipping `ask_clarification`?
- `agent/subagents/sql_writer.py` — did `sql_writer` follow a generic rule or blindly obey a bad brief?

### 4. Classify the root cause (pick the real layer!)
| Root cause type | Symptom | Where to fix |
|---|---|---|
| **Context gap** | Agent lacked grain, fan-out, filter, or ambiguity policy | `semantic_layer/metrics.yaml` (declarative, never case-specific) |
| **Role collision / prompt bug** | Orchestrator prescribed a broken join or skipped `ask_clarification` | `agent/orchestrator.py` / `agent/subagents/sql_writer.py` |
| **Middleware / schema gap** | Missing `[TABLES: ...]` fallback, duplicate prompt bloat, missing PK/FK | `agent/middleware.py` |
| **Eval harness false negative** | Agent answer is right; grader rejected shape/types/wording | `evals/evaluators.py` / `evals/gold_queries.py` |
| **Model capability limit** | Context was complete, yet small model misquoted SQL or invented rows | Compare larger model or enable `critic` (`thorough`) |

### 5. Fix declaratively, never by hardcoding test answers
- Never add case-specific strings or hardcoded answers for `olist-XXX`.
- Verify all base prompts stay dataset-agnostic (`tests/test_smoke.py::test_prompts_are_dataset_agnostic_when_semantic_layer_disabled`).

### 6. Re-run the exact targeted cases & verify before/after
```powershell
.\venv\Scripts\pytest.exe -v
.\venv\Scripts\python.exe -c "from evals.run_langfuse_eval import run_experiment_preset; [print(cid, run_experiment_preset('fast', case_id=cid, split='all', local_only=True)) for cid in ['olist-001','olist-017','olist-039','olist-051','olist-081']]"
```
Compare old vs. new runs side by side inside `/evals` → **Inspector** → **Run history**.
