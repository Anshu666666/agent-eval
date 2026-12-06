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
    <div className="w-full min-w-0 rounded-xl border border-border/70 bg-card/60 px-3.5 py-2.5">
      <button
        type="button"
        onClick={() => setPlanOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 text-left text-xs text-muted-foreground hover:text-foreground"
      >
        <span className="font-medium">
          {allDone
            ? `Plan completed (${todos.length} steps)`
            : `${completed.length} of ${todos.length} steps completed`}
        </span>
        <span className="flex items-center gap-1.5">
          {!allDone && isRunning && (
            <Loader2Icon className="size-3 animate-spin text-muted-foreground" />
          )}
          {planOpen ? (
            <ChevronDownIcon className="size-3.5" />
          ) : (
            <ChevronRightIcon className="size-3.5" />
          )}
        </span>
      </button>

      {planOpen && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {todos.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed">
              {item.status === "completed" ? (
                <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              ) : item.status === "in_progress" ? (
                <Loader2Icon className="mt-0.5 size-3.5 shrink-0 animate-spin text-foreground" />
              ) : (
                <CircleIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60" />
              )}
              <span
                className={
                  item.status === "completed"
                    ? "text-muted-foreground"
                    : item.status === "in_progress"
                      ? "font-medium text-foreground"
                      : "text-foreground/90"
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
