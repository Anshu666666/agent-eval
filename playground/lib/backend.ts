import type {
  AblationFlags,
  FreeModel,
  RunEvent,
  RunLogPayload,
  SmokeSuiteResult,
  TableMeta,
  TablePreview,
  ThreadSummary,
  TraceSummary,
} from "@/lib/types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  version?: string;
  db_exists?: boolean;
}> {
  const res = await fetch(`${API_BASE}/api/health`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  const data = await res.json();
  return { ok: data.status === "ok", ...data };
}

export async function fetchModels(): Promise<FreeModel[]> {
  const res = await fetch(`${API_BASE}/api/models`);
  if (!res.ok) throw new Error(`Failed to fetch /api/models (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.models) ? data.models : [];
}

export async function fetchTables(): Promise<TableMeta[]> {
  const res = await fetch(`${API_BASE}/api/tables`);
  if (!res.ok) throw new Error(`Failed to fetch /api/tables (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.tables) ? data.tables : [];
}

export async function fetchTablePreview(
  tableName: string,
  limit = 50
): Promise<TablePreview> {
  const res = await fetch(
    `${API_BASE}/api/tables/${encodeURIComponent(tableName)}?limit=${limit}`
  );
  if (!res.ok) {
    throw new Error(`Failed to load /api/tables/${tableName} (${res.status})`);
  }
  return res.json();
}

export async function fetchTableArtifact(fileName: string): Promise<unknown> {
  const res = await fetch(
    `${API_BASE}/api/tables/artifact/${encodeURIComponent(fileName)}`
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching table artifact ${fileName}`);
  }
  return res.json();
}

export async function fetchTraces(): Promise<TraceSummary[]> {
  const res = await fetch(`${API_BASE}/api/traces`);
  if (!res.ok) throw new Error(`Failed to fetch /api/traces (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.traces) ? data.traces : [];
}

export async function fetchTraceEvents(runId: string): Promise<RunEvent[]> {
  const res = await fetch(
    `${API_BASE}/api/traces/${encodeURIComponent(runId)}`
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch trace ${runId} (${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data?.events) ? data.events : [];
}

export async function fetchRunLog(runId: string): Promise<RunLogPayload> {
  const res = await fetch(`${API_BASE}/api/logs/${encodeURIComponent(runId)}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching /api/logs/${runId}`);
  }
  return res.json();
}

export interface RunActorTool {
  name: string;
  count: number;
  errors: number;
}

export interface RunActorSummary {
  actor: string;
  kind: string;
  tools: RunActorTool[];
}

export interface SubagentSchemaAttachment {
  subagent: string;
  subagent_instance: string;
  mode: "selective" | "fallback_all";
  tables: string[];
}

export interface RunContextSummary {
  run_id: string;
  model?: string | null;
  version?: string | null;
  flags: Partial<AblationFlags>;
  semantic_enabled: boolean;
  semantic_yaml: string;
  semantic_path: string;
  available_tables: string[];
  attached_schemas: Record<
    string,
    { row_count: number; columns: { name: string; type: string }[] }
  >;
  subagent_attachments: SubagentSchemaAttachment[];
  actors: RunActorSummary[];
  events_count: number;
  has_log_file: boolean;
}

export async function fetchRunContext(
  runId: string,
  signal?: AbortSignal
): Promise<RunContextSummary> {
  const res = await fetch(
    `${API_BASE}/api/runs/${encodeURIComponent(runId)}/context`,
    { signal, cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching /api/runs/${runId}/context`);
  }
  return res.json();
}

export function getAnonUserId(): string {
  if (typeof window === "undefined") return "recruiter_demo";
  const key = "olist_anon_user_id";
  let id = window.localStorage.getItem(key);
  if (!id) {
    id = `anon_${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(key, id);
  }
  return id;
}

export async function fetchThreads(): Promise<ThreadSummary[]> {
  const userId = getAnonUserId();
  const res = await fetch(`${API_BASE}/api/threads?user_id=${encodeURIComponent(userId)}`);
  if (!res.ok) throw new Error(`Failed to fetch /api/threads (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.threads) ? data.threads : [];
}

export async function fetchThreadDetail(
  threadId: string,
  signal?: AbortSignal
): Promise<{
  thread_id: string;
  status?: string;
  is_live?: boolean;
  live_run_id?: string | null;
  runs: { run_id: string; events: RunEvent[] }[];
}> {
  const res = await fetch(
    `${API_BASE}/api/threads/${encodeURIComponent(threadId)}`,
    { signal, cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`Failed to load thread ${threadId} (${res.status})`);
  }
  return res.json();
}

export interface RestoreThreadResult {
  thread_id: string;
  restored_run_id: string;
  checkpoint_id?: string | null;
  checkpoint_truncated: boolean;
  deleted_checkpoints: number;
  deleted_writes: number;
  kept_run_ids: string[];
  removed_run_ids: string[];
  status: string;
}

export async function restoreThreadCheckpoint(
  threadId: string,
  runId: string
): Promise<RestoreThreadResult> {
  const res = await fetch(
    `${API_BASE}/api/threads/${encodeURIComponent(threadId)}/restore`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ run_id: runId }),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      errText || `Failed to restore thread ${threadId} checkpoint (${res.status})`
    );
  }
  return res.json();
}

export async function clearAllHistory(): Promise<{
  cleared_threads: number;
  cleared_checkpoints: number;
  cleared_writes: number;
  cleared_traces: number;
  cleared_logs: number;
}> {
  const res = await fetch(`${API_BASE}/api/history/clear`, {
    method: "POST",
  });
  if (!res.ok) {
    throw new Error(`Failed to clear stored history (${res.status})`);
  }
  return res.json();
}

export async function runSmokeTests(): Promise<SmokeSuiteResult> {
  const res = await fetch(`${API_BASE}/api/tests/smoke`, { method: "POST" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} running /api/tests/smoke`);
  }
  return res.json();
}

export function getPlotUrl(plotFile: string): string {
  return `${API_BASE}/api/plots/${encodeURIComponent(plotFile)}`;
}

export interface EvalScore {
  name: string;
  value: number | boolean;
  comment: string;
}

export interface EvalJudgeStep {
  status: string;
  judge?: string;
  message?: string;
  value?: number | boolean;
  comment?: string;
}

export interface EvalAgentSql {
  sql: string;
  ok: boolean;
  rows: unknown[][];
  error?: string | null;
}

export interface EvalCaseSummary {
  id: string;
  tier: string;
  split: string;
  question: string;
  expected_action: string;
  has_gold_sql: boolean;
  rubric: string[];
  semantic_metric?: string | null;
  trap_note: string;
  run_count: number;
  latest_run_id?: string | null;
  latest_thread_id?: string | null;
  latest_preset?: string | null;
  latest_status?: string | null;
  latest_is_live?: boolean;
  latest_scores: EvalScore[];
  latest_updated_at?: string | null;
  latest_source?: string | null;
}

export interface EvalRunSummary {
  run_id: string;
  case_id: string;
  tier: string;
  split?: string | null;
  preset: string;
  model_name: string;
  agent_version: string;
  thread_id: string;
  source: string;
  status: string;
  is_live?: boolean;
  latency_seconds?: number | null;
  sql_count: number;
  tool_calls: number;
  scores: EvalScore[];
  error_message?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvalRunDetail extends EvalRunSummary {
  judge_steps: EvalJudgeStep[];
  agent_progress: string[];
  gold_sql?: string | null;
  gold_rows: unknown[][];
  agent_sqls: EvalAgentSql[];
  final_answer: string;
}

export type EvalStreamEvent = Record<string, unknown> & { type: string };

async function readJsonSseStream<T>(
  body: ReadableStream<Uint8Array>,
  onEvent: (ev: T) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processChunk = (chunk: string) => {
    for (const rawLine of chunk.split(/\r?\n/)) {
      if (!rawLine.startsWith("data: ")) continue;
      onEvent(JSON.parse(rawLine.slice(6)) as T);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const normalized = buffer.replace(/\r\n/g, "\n");
    const chunks = normalized.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      processChunk(chunk);
    }
  }

  if (buffer.trim()) {
    processChunk(buffer);
  }
}

export async function fetchEvalCases(signal?: AbortSignal): Promise<EvalCaseSummary[]> {
  const res = await fetch(`${API_BASE}/api/evals/cases`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Failed to fetch /api/evals/cases (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.cases) ? data.cases : [];
}

export async function fetchEvalRuns(
  caseId?: string,
  limit = 200,
  signal?: AbortSignal
): Promise<EvalRunSummary[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (caseId) params.set("case_id", caseId);
  const res = await fetch(`${API_BASE}/api/evals/runs?${params.toString()}`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Failed to fetch /api/evals/runs (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.runs) ? data.runs : [];
}

export async function fetchEvalRun(
  runId: string,
  signal?: AbortSignal
): Promise<EvalRunDetail> {
  const res = await fetch(`${API_BASE}/api/evals/runs/${encodeURIComponent(runId)}`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Failed to fetch eval run ${runId} (${res.status})`);
  return res.json();
}

export async function deleteEvalRun(runId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/evals/runs/${encodeURIComponent(runId)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Failed to delete eval run ${runId} (${res.status})`);
}

export async function clearEvalHistory(): Promise<{ cleared_eval_runs: number }> {
  const res = await fetch(`${API_BASE}/api/evals/history/clear`, {
    method: "POST",
  });
  if (!res.ok) throw new Error(`Failed to clear eval history (${res.status})`);
  return res.json();
}

export async function streamEvalRun(params: {
  caseId: string;
  preset: "fast" | "balanced" | "thorough";
  withLlmJudge?: boolean;
  signal: AbortSignal;
  onEvent: (ev: EvalStreamEvent) => void;
}): Promise<void> {
  const res = await fetch(`${API_BASE}/api/evals/run/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      case_id: params.caseId,
      preset: params.preset,
      with_llm_judge: params.withLlmJudge ?? true,
    }),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  await readJsonSseStream<EvalStreamEvent>(res.body, params.onEvent);
}

export async function streamEvalEvents(params: {
  runId: string;
  signal: AbortSignal;
  onEvent: (ev: EvalStreamEvent) => void;
}): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/evals/runs/${encodeURIComponent(params.runId)}/stream`,
    {
      method: "GET",
      signal: params.signal,
      cache: "no-store",
    }
  );
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  await readJsonSseStream<EvalStreamEvent>(res.body, params.onEvent);
}

export async function streamRunEvents(params: {
  runId: string;
  signal: AbortSignal;
  onEvent: (ev: RunEvent) => void;
}): Promise<void> {
  const res = await fetch(
    `${API_BASE}/api/runs/${encodeURIComponent(params.runId)}/stream`,
    {
      method: "GET",
      signal: params.signal,
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      errText
        ? `Backend error (${res.status}): ${errText}`
        : `HTTP ${res.status} calling /api/runs/${params.runId}/stream`
    );
  }

  if (!res.body) {
    throw new Error("No stream body returned from API.");
  }

  await readJsonSseStream<RunEvent>(res.body, params.onEvent);
}

export async function streamChatRun(params: {
  question: string;
  modelName: string;
  threadId?: string;
  userId?: string;
  resumeValue?: string;
  flags: AblationFlags;
  signal: AbortSignal;
  onEvent: (ev: RunEvent) => void;
}): Promise<void> {
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: params.signal,
    body: JSON.stringify({
      question: params.question,
      model_name: params.modelName,
      thread_id: params.threadId ?? null,
      user_id: params.userId ?? getAnonUserId(),
      resume_value: params.resumeValue ?? null,
      flags: params.flags,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      errText
        ? `Backend error (${res.status}): ${errText}`
        : `HTTP ${res.status} calling /api/chat/stream`
    );
  }

  if (!res.body) {
    throw new Error("No stream body returned from API.");
  }

  await readJsonSseStream<RunEvent>(res.body, params.onEvent);
}
