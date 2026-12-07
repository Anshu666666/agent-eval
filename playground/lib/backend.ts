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

export async function fetchThreadDetail(threadId: string): Promise<{
  thread_id: string;
  runs: { run_id: string; events: RunEvent[] }[];
}> {
  const res = await fetch(
    `${API_BASE}/api/threads/${encodeURIComponent(threadId)}`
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

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      const dataLine = chunk.split("\n").find((l) => l.startsWith("data: "));
      if (!dataLine) continue;
      const ev = JSON.parse(dataLine.slice(6)) as RunEvent;
      params.onEvent(ev);
    }
  }
}
