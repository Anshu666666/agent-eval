"use client"

import * as React from "react"
import { Spinner } from "@/components/ui/spinner"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import { PlanQueue, type PlanTodoItem } from "@/components/ai-elements/plan-queue"
import { Reasoning } from "@/components/ai-elements/reasoning"
import { StackTrace } from "@/components/ai-elements/stack-trace"
import {
  SubagentTrace,
  type SubagentGroupData,
} from "@/components/ai-elements/subagent-trace"
import { TaskTrace, type TaskGroupData } from "@/components/ai-elements/task-trace"
import type { ToolTraceData } from "@/components/ai-elements/tool-trace"
import type { BackendMode, ChatTurn, RunEvent, SqlResultTable } from "@/lib/types"
import {
  AlertTriangleIcon,
  HelpCircleIcon,
  MessageSquareCheckIcon,
  SparklesIcon,
  WorkflowIcon,
} from "lucide-react"

function classifyToolKind(toolName: string): TaskGroupData["kind"] {
  if (
    toolName.includes("schema") ||
    toolName.includes("list_tables") ||
    toolName.includes("describe")
  ) {
    return "schema"
  }
  if (toolName.includes("sql")) return "sql"
  if (toolName.includes("chart") || toolName.includes("plot")) return "chart"
  return "general"
}

function phaseTitleForKind(kind: TaskGroupData["kind"]): string {
  switch (kind) {
    case "schema":
      return "Inspected Olist DuckDB schema"
    case "sql":
      return "Executed analytical SQL queries"
    case "critic":
      return "Audited semantics & join grain"
    case "chart":
      return "Generated Plotly visualization"
    default:
      return "Orchestrator helper tools"
  }
}

interface ClarificationEventEntry {
  id: string
  kind: "requested" | "answered"
  question: string
  answer?: string
}

function buildChainModel(events: RunEvent[], status: ChatTurn["status"]) {
  let todos: PlanTodoItem[] = []
  const reasoningParts: string[] = []
  const errors: { id: string; text: string; sql?: string }[] = []
  const clarifications: ClarificationEventEntry[] = []

  const subagentsList: SubagentGroupData[] = []
  const subagentsByKey = new Map<string, SubagentGroupData>()
  const rootToolsMap = new Map<string, ToolTraceData>()

  const sqlToolCallIds = new Set(
    events
      .filter((e) => e.event_type === "sql_executed" && e.payload?.tool_call_id)
      .map((e) => String(e.payload.tool_call_id))
  )
  const sqlKeys = new Set(
    events
      .filter((e) => e.event_type === "sql_executed" && e.payload?.sql)
      .map(
        (e) =>
          `${String(e.payload.parent_tool_call_id ?? "")}::${String(e.payload.sql).trim()}`
      )
  )

  const resolveSubagent = (payload: Record<string, unknown>) => {
    const parentId = payload.parent_tool_call_id
      ? String(payload.parent_tool_call_id)
      : ""
    if (parentId && subagentsByKey.has(parentId)) {
      return subagentsByKey.get(parentId)
    }
    const inst = payload.subagent_instance
      ? String(payload.subagent_instance)
      : ""
    if (inst && subagentsByKey.has(inst)) {
      return subagentsByKey.get(inst)
    }
    return undefined
  }

  for (const ev of events) {
    const payload = ev.payload ?? {}

    if (ev.event_type === "plan_updated" && Array.isArray(payload.todos)) {
      todos = (payload.todos as Array<Record<string, unknown>>).map((t) => ({
        content: String(t.content ?? ""),
        status:
          t.status === "in_progress" || t.status === "completed"
            ? t.status
            : "pending",
      }))
    } else if (ev.event_type === "reasoning") {
      const txt = String(payload.text ?? payload.reasoning ?? "")
      if (txt.trim()) reasoningParts.push(txt)
    } else if (ev.event_type === "subagent_started") {
      const callId = payload.tool_call_id ? String(payload.tool_call_id) : ""
      const instance = payload.subagent_instance
        ? String(payload.subagent_instance)
        : ""
      const key = callId || instance || `${ev.actor}-${ev.seq}`
      const group: SubagentGroupData = {
        id: key,
        actor: String(payload.subagent ?? ev.actor ?? "Subagent"),
        instanceId: instance || key,
        status: "running",
        instruction:
          payload.description || payload.instruction
            ? String(payload.description ?? payload.instruction)
            : undefined,
        tools: [],
        errors: [],
      }
      subagentsList.push(group)
      subagentsByKey.set(key, group)
      if (callId) subagentsByKey.set(callId, group)
      if (instance) subagentsByKey.set(instance, group)
    } else if (ev.event_type === "subagent_finished") {
      const callId = payload.tool_call_id ? String(payload.tool_call_id) : ""
      const instance = payload.subagent_instance
        ? String(payload.subagent_instance)
        : ""
      const existing =
        (callId ? subagentsByKey.get(callId) : undefined) ??
        (instance ? subagentsByKey.get(instance) : undefined) ??
        [...subagentsList]
          .reverse()
          .find(
            (s) =>
              s.actor === String(payload.subagent ?? ev.actor) &&
              s.status === "running"
          )
      if (existing) {
        existing.status = payload.error ? "error" : "done"
        if (typeof payload.elapsed_ms === "number") {
          existing.elapsedMs = payload.elapsed_ms
        }
        const summaryText = payload.output ?? payload.answer
        if (summaryText) {
          existing.summary = String(summaryText)
        }
      }
    } else if (ev.event_type === "critic_verdict") {
      const passed = payload.verdict
        ? String(payload.verdict).toUpperCase() === "PASS"
        : Boolean(payload.passed ?? payload.approved ?? true)
      const reason = String(
        payload.details ?? payload.reason ?? payload.verdict ?? "Reviewed SQL grain"
      )
      const criticTarget =
        resolveSubagent(payload) ??
        [...subagentsList]
          .reverse()
          .find((s) => s.actor.toLowerCase().includes("critic")) ??
        (() => {
          const created: SubagentGroupData = {
            id: `critic-${ev.seq}`,
            actor: "critic",
            status: passed ? "done" : "error",
            tools: [],
            errors: [],
          }
          subagentsList.push(created)
          return created
        })()
      criticTarget.criticVerdict = { passed, reason }
      criticTarget.status = passed ? "done" : "error"
    } else if (ev.event_type === "tool_call_started") {
      const callId = String(payload.tool_call_id ?? `call-${ev.seq}`)
      const toolName = String(payload.tool ?? payload.tool_name ?? "tool")
      if (toolName === "task" || toolName === "write_todos") continue

      const argsObj =
        typeof payload.args === "object" && payload.args !== null
          ? (payload.args as Record<string, unknown>)
          : undefined
      if (
        toolName === "run_sql" &&
        (sqlToolCallIds.has(callId) ||
          sqlKeys.has(
            `${String(payload.parent_tool_call_id ?? "")}::${String(argsObj?.sql ?? "").trim()}`
          ))
      ) {
        continue
      }

      const toolItem: ToolTraceData = {
        id: callId,
        toolName,
        status: "running",
        args: argsObj,
      }

      const parentSubagent = resolveSubagent(payload)
      if (parentSubagent) {
        parentSubagent.tools.push(toolItem)
      } else {
        rootToolsMap.set(callId, toolItem)
      }
    } else if (ev.event_type === "tool_call_finished") {
      const callId = String(payload.tool_call_id ?? `call-${ev.seq}`)
      const parentSubagent = resolveSubagent(payload)
      const targetList = parentSubagent
        ? parentSubagent.tools
        : Array.from(rootToolsMap.values())

      const found = targetList.find((t) => t.id === callId)
      if (found) {
        found.status = payload.error ? "error" : "done"
        found.outputPreview = payload.output_preview
          ? String(payload.output_preview)
          : undefined
        if (typeof payload.elapsed_ms === "number") {
          found.elapsedMs = payload.elapsed_ms
        }
        if (payload.error) {
          found.errorMessage = String(payload.error)
        }
      }
    } else if (ev.event_type === "sql_executed") {
      const sqlPayload = payload as unknown as SqlResultTable
      const sqlTool: ToolTraceData = {
        id: `sql-${ev.seq}`,
        toolName: "run_sql",
        status: sqlPayload.ok ? "done" : "error",
        elapsedMs: sqlPayload.elapsed_ms,
        sqlResult: sqlPayload,
        errorMessage: sqlPayload.error,
      }

      const parentSubagent = resolveSubagent(payload)
      if (parentSubagent) {
        parentSubagent.tools.push(sqlTool)
      } else {
        rootToolsMap.set(sqlTool.id, sqlTool)
      }
    } else if (ev.event_type === "clarification_requested") {
      clarifications.push({
        id: `clar-req-${ev.seq}`,
        kind: "requested",
        question: String(payload.question ?? "Clarification requested"),
      })
    } else if (ev.event_type === "clarification_answered") {
      clarifications.push({
        id: `clar-ans-${ev.seq}`,
        kind: "answered",
        question: String(payload.question ?? "Clarification"),
        answer: String(payload.answer ?? ""),
      })
    } else if (ev.event_type === "error") {
      errors.push({
        id: `err-${ev.seq}`,
        text: String(payload.error ?? payload.message ?? "Execution error"),
      })
    } else if (ev.event_type === "run_warning") {
      errors.push({
        id: `warn-${ev.seq}`,
        text: `Warning (${String(payload.kind ?? "run")}): ${String(payload.message ?? "")}`,
      })
    }
  }

  const rootTools = Array.from(rootToolsMap.values())
  const taskGroupsMap = new Map<TaskGroupData["kind"], TaskGroupData>()
  for (const tool of rootTools) {
    const kind = classifyToolKind(tool.toolName)
    if (!taskGroupsMap.has(kind)) {
      taskGroupsMap.set(kind, {
        id: `task-${kind}`,
        title: phaseTitleForKind(kind),
        kind,
        status: "done",
        tools: [],
      })
    }
    const group = taskGroupsMap.get(kind)!
    group.tools.push(tool)
    if (tool.status === "error") group.status = "error"
    else if (tool.status === "running" && group.status !== "error") {
      group.status = "running"
    }
  }

  const sqlCount = events.filter((e) => e.event_type === "sql_executed").length
  const subagentCount = subagentsList.length
  const hasError =
    status === "error" ||
    errors.length > 0 ||
    subagentsList.some((s) => s.status === "error")

  return {
    todos,
    reasoningText: reasoningParts.join("\n\n"),
    subagents: subagentsList,
    tasks: Array.from(taskGroupsMap.values()),
    clarifications,
    errors,
    sqlCount,
    subagentCount,
    hasError,
  }
}

interface ChainOfThoughtProps {
  events: RunEvent[]
  status: ChatTurn["status"]
  elapsedMs?: number
  mode?: BackendMode
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function ChainOfThought({
  events,
  status,
  elapsedMs,
  mode = "sandbox",
  defaultOpen,
  open: controlledOpen,
  onOpenChange,
}: ChainOfThoughtProps) {
  const isRunning = status === "running"
  const [userOpen, setUserOpen] = React.useState<boolean | null>(null)
  const open = controlledOpen ?? userOpen ?? (defaultOpen ?? false)
  const handleOpenChange = (next: boolean) => {
    setUserOpen(next)
    onOpenChange?.(next)
  }

  const model = React.useMemo(
    () => buildChainModel(events, status),
    [events, status]
  )

  if (events.length === 0) return null

  const summaryParts: string[] = []
  if (typeof elapsedMs === "number" && elapsedMs > 0) {
    summaryParts.push(`${(elapsedMs / 1000).toFixed(1)}s`)
  }
  if (model.sqlCount > 0) {
    summaryParts.push(`${model.sqlCount} SQL`)
  }
  if (model.subagentCount > 0) {
    summaryParts.push(`${model.subagentCount} subagents`)
  }

  let liveStatus = "Executing analytical chain of thought"
  if (isRunning && events.length > 0) {
    const lastEv = events[events.length - 1]
    const p = lastEv.payload ?? {}
    if (lastEv.event_type === "tool_call_started") {
      const sa = typeof p.subagent === "string" ? p.subagent : ""
      const tool = typeof p.tool === "string" ? p.tool : "tool"
      liveStatus = sa ? `Subagent ${sa} executing ${tool}...` : `Executing ${tool}...`
    } else if (lastEv.event_type === "subagent_started") {
      const sa = typeof p.subagent === "string" ? p.subagent : "subagent"
      liveStatus = `Subagent ${sa} running...`
    } else if (lastEv.event_type === "schema_attached") {
      liveStatus = "Attaching table schemas..."
    } else if (lastEv.event_type === "sql_executed") {
      const tbl = typeof p.table_name === "string" ? p.table_name : "query"
      liveStatus = `Executed SQL (${tbl})...`
    } else if (lastEv.event_type === "plan_updated") {
      liveStatus = "Updating execution plan..."
    } else if (lastEv.event_type === "plot_generated") {
      liveStatus = "Generated interactive chart..."
    }
  }

  const headerTitle = isRunning
    ? liveStatus
    : model.hasError
      ? "Chain of thought finished with warnings"
      : "Chain of thought"

  return (
    <Trace className="w-full">
      <TraceCollapsible open={open} onOpenChange={(next) => setUserOpen(next)}>
        <TraceCollapsibleTrigger>
          <TraceLine
            status={
              isRunning ? "running" : model.hasError ? "error" : undefined
            }
          >
            <TraceIcon>
              {isRunning ? (
                <Spinner className="text-blue-600 dark:text-blue-400" />
              ) : model.hasError ? (
                <AlertTriangleIcon />
              ) : (
                <WorkflowIcon className="text-blue-600 dark:text-blue-400" />
              )}
            </TraceIcon>
            <TraceTitle>{headerTitle}</TraceTitle>
            {summaryParts.length > 0 && (
              <TraceDescription className="text-blue-700/80 dark:text-blue-400/90">
                {summaryParts.join(" · ")}
              </TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent keepMounted>
          <div className="flex flex-col gap-3">
            {model.reasoningText && (
              <Reasoning
                text={model.reasoningText}
                isRunning={isRunning}
                durationMs={elapsedMs}
                defaultOpen={false}
              />
            )}

            {model.tasks.map((task) => (
              <TaskTrace
                key={task.id}
                task={task}
                mode={mode}
                defaultOpen={false}
              />
            ))}

            {model.subagents.map((sub) => (
              <SubagentTrace
                key={sub.id}
                subagent={sub}
                mode={mode}
                defaultOpen={false}
              />
            ))}

            {model.clarifications.map((clar) => (
              <TraceLine key={clar.id}>
                <TraceIcon>
                  {clar.kind === "answered" ? (
                    <MessageSquareCheckIcon className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <HelpCircleIcon className="text-amber-600 dark:text-amber-400" />
                  )}
                </TraceIcon>
                <TraceTitle>
                  {clar.kind === "answered"
                    ? `Clarification recorded: ${clar.answer}`
                    : `Clarification asked: ${clar.question}`}
                </TraceTitle>
              </TraceLine>
            ))}

            {model.errors.map((err) => (
              <StackTrace key={err.id} error={err.text} sqlContext={err.sql} />
            ))}

            {!model.reasoningText &&
              model.todos.length === 0 &&
              model.tasks.length === 0 &&
              model.subagents.length === 0 &&
              model.clarifications.length === 0 &&
              model.errors.length === 0 && (
                <TraceLine>
                  <TraceIcon>
                    <SparklesIcon />
                  </TraceIcon>
                  <TraceTitle>
                    Processed {events.length} orchestrator events
                  </TraceTitle>
                </TraceLine>
              )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
