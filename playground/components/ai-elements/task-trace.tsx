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
import { ToolTrace, type ToolTraceData } from "@/components/ai-elements/tool-trace"
import { TruncatedTextDropdown } from "@/components/ai-elements/truncated-text"
import type { BackendMode } from "@/lib/types"
import {
  BarChart3Icon,
  DatabaseZapIcon,
  FolderSearchIcon,
  LayersIcon,
  ShieldCheckIcon,
} from "lucide-react"

export interface TaskGroupData {
  id: string
  title: string
  kind: "schema" | "sql" | "critic" | "chart" | "general"
  status: "running" | "done" | "error"
  tools: ToolTraceData[]
  notes?: string[]
}

export function TaskTrace({
  task,
  mode = "sandbox",
  defaultOpen = false,
}: {
  task: TaskGroupData
  mode?: BackendMode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = React.useState(defaultOpen)

  const Icon =
    task.kind === "schema"
      ? FolderSearchIcon
      : task.kind === "sql"
        ? DatabaseZapIcon
        : task.kind === "critic"
          ? ShieldCheckIcon
          : task.kind === "chart"
            ? BarChart3Icon
            : LayersIcon

  const iconColor =
    task.status === "error"
      ? "text-destructive"
      : task.kind === "schema"
        ? "text-sky-600 dark:text-sky-400"
        : task.kind === "sql"
          ? "text-emerald-600 dark:text-emerald-400"
          : task.kind === "critic"
            ? "text-emerald-600 dark:text-emerald-400"
            : task.kind === "chart"
              ? "text-teal-600 dark:text-teal-400"
              : "text-blue-600 dark:text-blue-400"

  const itemCount = task.tools.length + (task.notes?.length ?? 0)

  return (
    <Trace className="w-full">
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine
            status={
              task.status === "error"
                ? "error"
                : task.status === "running"
                  ? "running"
                  : undefined
            }
          >
            <TraceIcon>
              {task.status === "running" ? (
                <Spinner className={iconColor} />
              ) : (
                <Icon className={iconColor} />
              )}
            </TraceIcon>
            <TraceTitle>{task.title}</TraceTitle>
            {itemCount > 0 && (
              <TraceDescription>
                {itemCount} {itemCount === 1 ? "step" : "steps"}
              </TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent>
          <div className="flex flex-col gap-2">
            {task.tools.map((tool) => (
              <ToolTrace key={tool.id} tool={tool} mode={mode} defaultOpen={false} />
            ))}
            {task.notes?.map((note, idx) => (
              <TruncatedTextDropdown
                key={`note-${idx}`}
                text={note}
                maxChars={140}
                label="full note"
                className="text-xs leading-relaxed text-muted-foreground"
              />
            ))}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
