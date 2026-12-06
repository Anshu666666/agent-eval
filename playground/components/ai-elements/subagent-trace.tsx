"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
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
import { StackTrace } from "@/components/ai-elements/stack-trace"
import { ToolTrace, type ToolTraceData } from "@/components/ai-elements/tool-trace"
import { TruncatedTextDropdown } from "@/components/ai-elements/truncated-text"
import type { BackendMode } from "@/lib/types"
import { BotIcon, ShieldAlertIcon, ShieldCheckIcon } from "lucide-react"

export interface SubagentGroupData {
  id: string
  actor: string
  instanceId?: string
  status: "running" | "done" | "error"
  elapsedMs?: number
  instruction?: string
  tools: ToolTraceData[]
  errors: string[]
  criticVerdict?: {
    passed: boolean
    reason: string
  }
  summary?: string
}

function getActorBadgeClasses(actor: string): string {
  const lower = actor.toLowerCase()
  if (lower.includes("critic")) {
    return "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
  }
  if (lower.includes("sql")) {
    return "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
  }
  if (lower.includes("plot")) {
    return "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300"
  }
  return "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
}

export function SubagentTrace({
  subagent,
  mode = "sandbox",
  defaultOpen = false,
}: {
  subagent: SubagentGroupData
  mode?: BackendMode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = React.useState(defaultOpen)

  const hasError =
    subagent.status === "error" ||
    subagent.errors.length > 0 ||
    Boolean(subagent.criticVerdict && !subagent.criticVerdict.passed)
  const isRunning = subagent.status === "running"

  return (
    <Trace className="w-full">
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine
            status={hasError ? "error" : isRunning ? "running" : undefined}
          >
            <TraceIcon>
              {isRunning ? (
                <Spinner className="text-sky-600 dark:text-sky-400" />
              ) : subagent.criticVerdict ? (
                subagent.criticVerdict.passed ? (
                  <ShieldCheckIcon className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ShieldAlertIcon className="text-destructive" />
                )
              ) : (
                <BotIcon className="text-sky-600 dark:text-sky-400" />
              )}
            </TraceIcon>
            <TraceTitle>Subagent:</TraceTitle>
            <Badge
              variant="outline"
              className={`h-4 px-1.5 font-mono text-[10px] ${getActorBadgeClasses(subagent.actor)}`}
            >
              {subagent.actor}
            </Badge>
            {subagent.tools.length > 0 && (
              <Badge
                variant="secondary"
                className="h-4 bg-muted px-1.5 text-[10px]"
              >
                {subagent.tools.length}{" "}
                {subagent.tools.length === 1 ? "tool" : "tools"}
              </Badge>
            )}
            {subagent.criticVerdict && (
              <Badge
                variant={
                  subagent.criticVerdict.passed ? "outline" : "destructive"
                }
                className={
                  subagent.criticVerdict.passed
                    ? "h-4 border-emerald-500/40 bg-emerald-500/10 px-1.5 text-[10px] text-emerald-700 dark:text-emerald-300"
                    : "h-4 px-1.5 text-[10px]"
                }
              >
                {subagent.criticVerdict.passed ? "APPROVED" : "REJECTED"}
              </Badge>
            )}
            {typeof subagent.elapsedMs === "number" && subagent.elapsedMs > 0 && (
              <TraceDescription>{subagent.elapsedMs} ms</TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent keepMounted>
          <div className="flex flex-col gap-2.5">
            {subagent.instruction && (
              <TruncatedTextDropdown
                text={subagent.instruction}
                maxChars={140}
                label="full prompt"
              />
            )}

            {subagent.criticVerdict && (
              <div
                className={
                  subagent.criticVerdict.passed
                    ? "rounded-lg border border-emerald-500/35 bg-emerald-500/5 px-3 py-2 text-xs"
                    : "rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2 text-xs"
                }
              >
                <div className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
                  {subagent.criticVerdict.passed ? (
                    <ShieldCheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldAlertIcon className="size-3.5 text-destructive" />
                  )}
                  <span>
                    Critic Verdict:{" "}
                    {subagent.criticVerdict.passed ? "Approved" : "Rejected"}
                  </span>
                </div>
                <TruncatedTextDropdown
                  text={subagent.criticVerdict.reason}
                  maxChars={140}
                  label="full verdict"
                  className="text-xs leading-relaxed text-muted-foreground"
                />
              </div>
            )}

            {subagent.tools.map((tool) => (
              <ToolTrace key={tool.id} tool={tool} mode={mode} defaultOpen={false} />
            ))}

            {subagent.errors.map((err, idx) => (
              <StackTrace key={`err-${idx}`} error={err} />
            ))}

            {subagent.summary && (
              <div className="rounded-md bg-muted/60 px-2.5 py-2">
                <TruncatedTextDropdown
                  text={subagent.summary}
                  maxChars={140}
                  label="full output"
                  className="text-xs leading-relaxed text-foreground"
                />
              </div>
            )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
