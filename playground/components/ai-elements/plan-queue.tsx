"use client"

import * as React from "react"
import { Progress } from "@/components/ui/progress"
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
import {
  CircleCheckIcon,
  CircleDashedIcon,
  ListChecksIcon,
  ListTodoIcon,
  RouteIcon,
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
  defaultOpen = false,
}: PlanQueueProps) {
  const [planOpen, setPlanOpen] = React.useState(defaultOpen)
  const [pendingQueueOpen, setPendingQueueOpen] = React.useState(false)
  const [completedQueueOpen, setCompletedQueueOpen] = React.useState(false)

  if (todos.length === 0) return null

  const completed = todos.filter((t) => t.status === "completed")
  const pendingOrActive = todos.filter((t) => t.status !== "completed")
  const allDone = completed.length === todos.length
  const pct = Math.round((completed.length / todos.length) * 100)

  return (
    <div className="flex w-full min-w-0 flex-col gap-2.5">
      <Trace>
        <TraceCollapsible open={planOpen} onOpenChange={setPlanOpen}>
          <TraceCollapsibleTrigger>
            <TraceLine status={!allDone && isRunning ? "running" : undefined}>
              <TraceIcon>
                <RouteIcon className="text-sky-600 dark:text-sky-400" />
              </TraceIcon>
              <TraceTitle>
                {allDone
                  ? `Execution plan completed (${todos.length} steps)`
                  : `${completed.length} of ${todos.length} plan steps done`}
              </TraceTitle>
              <TraceDescription className="text-sky-700 dark:text-sky-300">
                {pct}%
              </TraceDescription>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <div className="flex flex-col gap-3">
              <Progress
                value={pct}
                aria-label="Execution plan completion"
                className="max-w-sm **:data-[slot=progress-indicator]:bg-sky-600 dark:**:data-[slot=progress-indicator]:bg-sky-400"
              />
              <Trace>
                {todos.map((item, idx) => {
                  const statusAttr =
                    item.status === "in_progress"
                      ? ("running" as const)
                      : item.status === "pending"
                        ? ("pending" as const)
                        : undefined
                  return (
                    <TraceLine key={idx} status={statusAttr}>
                      <TraceIcon>
                        {item.status === "completed" ? (
                          <CircleCheckIcon className="text-emerald-600 dark:text-emerald-400" />
                        ) : item.status === "in_progress" ? (
                          <Spinner className="text-amber-500 dark:text-amber-400" />
                        ) : (
                          <CircleDashedIcon />
                        )}
                      </TraceIcon>
                      <TraceTitle>{item.content}</TraceTitle>
                      <TraceDescription className="capitalize">
                        {item.status.replace("_", " ")}
                      </TraceDescription>
                    </TraceLine>
                  )
                })}
              </Trace>
            </div>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>

      {/* Queue AI Element: splits active/queued items vs completed items */}
      <Trace className="rounded-lg border bg-card/50 px-3 py-2.5">
        {pendingOrActive.length > 0 && (
          <TraceCollapsible
            open={pendingQueueOpen}
            onOpenChange={setPendingQueueOpen}
          >
            <TraceCollapsibleTrigger>
              <TraceLine status={isRunning ? "running" : undefined}>
                <TraceIcon>
                  <ListTodoIcon className="text-amber-600 dark:text-amber-400" />
                </TraceIcon>
                <TraceTitle>{pendingOrActive.length} to do</TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <Trace>
                {pendingOrActive.map((item, idx) => (
                  <TraceLine
                    key={`todo-${idx}`}
                    status={
                      item.status === "in_progress" ? "running" : "pending"
                    }
                  >
                    <TraceIcon>
                      {item.status === "in_progress" ? (
                        <Spinner className="text-amber-500" />
                      ) : (
                        <CircleDashedIcon />
                      )}
                    </TraceIcon>
                    <TraceTitle>{item.content}</TraceTitle>
                  </TraceLine>
                ))}
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        )}

        {completed.length > 0 && (
          <TraceCollapsible
            open={completedQueueOpen}
            onOpenChange={setCompletedQueueOpen}
          >
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <ListChecksIcon className="text-emerald-600 dark:text-emerald-400" />
                </TraceIcon>
                <TraceTitle>{completed.length} completed</TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <Trace>
                {completed.map((item, idx) => (
                  <TraceLine key={`done-${idx}`}>
                    <TraceIcon>
                      <CircleCheckIcon className="text-emerald-600 dark:text-emerald-400" />
                    </TraceIcon>
                    <TraceTitle>{item.content}</TraceTitle>
                  </TraceLine>
                ))}
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        )}
      </Trace>
    </div>
  )
}
