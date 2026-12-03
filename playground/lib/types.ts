export type EventType =
  | "run_started"
  | "plan_updated"
  | "reasoning"
  | "subagent_started"
  | "subagent_finished"
  | "tool_call_started"
  | "tool_call_finished"
  | "sql_executed"
  | "plot_generated"
  | "critic_verdict"
  | "clarification_requested"
  | "clarification_answered"
  | "answer_chunk"
  | "run_finished"
  | "error";

export interface RunEvent {
  run_id: string;
  seq: number;
  timestamp: string;
  event_type: EventType;
  actor: string;
  ns: string[];
  payload: Record<string, any>;
}

export interface AblationFlags {
  enable_critic: boolean;
  enable_semantic_layer: boolean;
  enable_clarification: boolean;
  enable_memory: boolean;
}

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
  rows?: any[][];
  row_count?: number;
  truncated?: boolean;
  elapsed_ms?: number;
  error?: string;
  table_file?: string;
  subagent?: string;
  subagent_instance?: string;
  parent_tool_call_id?: string;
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
}
