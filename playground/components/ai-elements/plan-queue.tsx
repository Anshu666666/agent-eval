"use client"

import * as React from "react"
import {
  CheckCircle2Icon,
  CircleIcon,
  Loader2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
} from "lucide-react"

export interface PlanTodoItem {
  content: string
  status: "pending" | "in_progress" | "completed"
}

interface PlanQueueProps {
  todos: PlanTodoItem[]
  isRunning?: boolean
  defaultOpen?: boolean
}

export function PlanQueue({
  todos,
  isRunning = false,
  defaultOpen = true,
}: PlanQueueProps) {
  const [planOpen, setPlanOpen] = React.useState(defaultOpen)

  if (todos.length === 0) return null

  const completed = todos.filter((t) => t.status === "completed")
  const allDone = completed.length === todos.length

  return (
    <div
      className={`w-full max-w-lg min-w-0 rounded-xl border px-3.5 py-2.5 transition-colors ${
        allDone
          ? "border-emerald-500/25 bg-emerald-500/[0.04]"
          : "border-blue-500/25 bg-blue-500/[0.04]"
      }`}
    >
      <button
        type="button"
        onClick={() => setPlanOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 text-left text-xs text-muted-foreground hover:text-foreground"
      >
        <span className="flex items-center gap-2 font-medium">
          <span
            className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
              allDone
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "bg-blue-500/15 text-blue-600 dark:text-blue-400"
            }`}
          >
            {completed.length}/{todos.length}
          </span>
          <span>
            {allDone
              ? "Plan completed"
              : "Execution plan"}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          {!allDone && isRunning && (
            <Loader2Icon className="size-3 animate-spin text-blue-500" />
          )}
          {planOpen ? (
            <ChevronDownIcon className="size-3.5" />
          ) : (
            <ChevronRightIcon className="size-3.5" />
          )}
        </span>
      </button>

      {planOpen && (
        <ul className="mt-2.5 flex flex-col gap-1.5">
          {todos.map((item, idx) => (
            <li
              key={idx}
              className={`flex items-start gap-2 rounded-md px-1.5 py-1 text-xs leading-relaxed ${
                item.status === "in_progress"
                  ? "bg-blue-500/10"
                  : ""
              }`}
            >
              {item.status === "completed" ? (
                <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
              ) : item.status === "in_progress" ? (
                <Loader2Icon className="mt-0.5 size-3.5 shrink-0 animate-spin text-blue-500" />
              ) : (
                <CircleIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50" />
              )}
              <span
                className={
                  item.status === "completed"
                    ? "text-muted-foreground"
                    : item.status === "in_progress"
                      ? "font-medium text-foreground"
                      : "text-foreground/85"
                }
              >
                {item.content}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
