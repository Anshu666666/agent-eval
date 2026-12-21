export type EventType =
  | "run_started"
  | "plan_updated"
  | "reasoning"
  | "subagent_started"
  | "schema_attached"
  | "subagent_finished"
  | "result_tables_selected"
  | "tool_call_started"
  | "tool_call_finished"
  | "sql_executed"
  | "plot_generated"
  | "critic_verdict"
  | "clarification_requested"
  | "clarification_answered"
  | "answer_chunk"
  | "run_finished"
  | "run_warning"
  | "error";

export interface RunEvent {
  run_id: string;
  seq: number;
  timestamp: string;
  event_type: EventType;
  actor: string;
  ns: string[];
  payload: Record<string, unknown>;
}

export interface AblationFlags {
  enable_critic: boolean;
  enable_semantic_layer: boolean;
  enable_clarification: boolean;
  enable_memory: boolean;
}

export type EffortLevel = "fast" | "balanced" | "thorough";

export interface FreeModel {
  id: string;
  label: string;
  provider: string;
  context_length?: number | null;
  max_completion_tokens?: number | null;
}

export interface SqlResultTable {
  ok: boolean;
  sql: string;
  columns?: string[];
  rows?: unknown[][];
  row_count?: number;
  truncated?: boolean;
  elapsed_ms?: number;
  error?: string;
  table_name?: string;
  table_file?: string;
  csv_path?: string;
  subagent?: string;
  subagent_instance?: string;
  parent_tool_call_id?: string;
}

export interface ToolApprovalPrompt {
  id: string;
  toolName: string;
  command: string;
  description: string;
  status: "approval-requested" | "approved" | "denied";
  approvedText?: string;
  deniedText?: string;
}

export interface AttachmentFile {
  id: string;
  name: string;
  sizeLabel: string;
  state: "idle" | "uploading" | "processing" | "error" | "done";
}

export interface ChatTurn {
  id: string;
  question: string;
  run_id?: string;
  model?: string;
  flags?: AblationFlags;
  status: "running" | "interrupted" | "done" | "error";
  events: RunEvent[];
  answer: string;
  elapsed_ms?: number;
  interrupt_question?: string;
  interrupt_options?: string[];
  thread_id?: string;
  checkpoint_label?: string;
  attachments?: AttachmentFile[];
  approval?: ToolApprovalPrompt;
  feedback?: "like" | "dislike" | null;
}

export interface TableColumnMeta {
  name: string;
  type: string;
}

export interface TableMeta {
  name: string;
  row_count: number;
  columns: TableColumnMeta[];
}

export interface TablePreview {
  name: string;
  columns: TableColumnMeta[];
  rows: unknown[][];
}

export interface TraceSummary {
  run_id: string;
  question: string;
  model: string;
  timestamp: string;
  flags: Record<string, boolean>;
}

export interface ThreadSummary {
  thread_id: string;
  title: string;
  model: string;
  run_ids: string[];
  status: string;
  updated_at: string;
}

export interface SmokeCase {
  name: string;
  status: "passed" | "failed" | "skipped" | "error";
  error?: string;
}

export interface SmokeSuiteResult {
  ok: boolean;
  passed: number;
  failed: number;
  total: number;
  duration: string;
  cases: SmokeCase[];
  output?: string;
}

export interface RunLogPayload {
  run_id: string;
  log: string;
  jsonl: string;
  events: RunEvent[];
}

export type BackendMode = "sandbox" | "live";
