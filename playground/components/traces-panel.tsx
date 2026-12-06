"use client"

import * as React from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import type { ThreadSummary, TraceSummary } from "@/lib/types"
import {
  ClockIcon,
  HistoryIcon,
  MessageSquareIcon,
  PlayIcon,
  RefreshCwIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react"

interface TracesPanelProps {
  traces: TraceSummary[]
  threads: ThreadSummary[]
  activeTraceId?: string
  activeThreadId?: string
  isLoading: boolean
  isClearing: boolean
  onRefresh: () => void
  onLoadTrace: (trace: TraceSummary) => void
  onLoadThread: (thread: ThreadSummary) => void
  onClearAll: () => Promise<void> | void
}

function formatTimestamp(ts?: string) {
  if (!ts) return "Unknown time"
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ts
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function TracesPanel({
  traces,
  threads,
  activeTraceId,
  activeThreadId,
  isLoading,
  isClearing,
  onRefresh,
  onLoadTrace,
  onLoadThread,
  onClearAll,
}: TracesPanelProps) {
  const [query, setQuery] = React.useState("")
  const [confirmClearOpen, setConfirmClearOpen] = React.useState(false)

  const q = query.trim().toLowerCase()

  const filteredTraces = React.useMemo(() => {
    if (!q) return traces
    return traces.filter(
      (t) =>
        t.question.toLowerCase().includes(q) ||
        t.run_id.toLowerCase().includes(q) ||
        t.model.toLowerCase().includes(q)
    )
  }, [traces, q])

  const filteredThreads = React.useMemo(() => {
    if (!q) return threads
    return threads.filter(
      (th) =>
        th.title.toLowerCase().includes(q) ||
        th.thread_id.toLowerCase().includes(q) ||
        th.model.toLowerCase().includes(q)
    )
  }, [threads, q])

  const hasAny = traces.length > 0 || threads.length > 0

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <HistoryIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-semibold tracking-tight">
              Past Traces &amp; Saved Conversations
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Inspect persisted SQLite conversations and JSONL agent execution traces, or clear stored history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter traces or threads…"
              className="h-8 w-56 pl-8 text-xs"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading || isClearing}
            onClick={onRefresh}
          >
            <RefreshCwIcon
              data-icon="inline-start"
              className={isLoading ? "animate-spin" : ""}
            />
            <span>Refresh</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasAny || isClearing}
            onClick={() => setConfirmClearOpen(true)}
            className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2Icon data-icon="inline-start" />
            <span>{isClearing ? "Clearing…" : "Clear All"}</span>
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Past Run Traces */}
        <Card>
          <CardHeader className="border-b">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HistoryIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
                <CardTitle className="text-sm">Past Run Traces</CardTitle>
              </div>
              <Badge variant="outline" className="font-mono text-xs tabular-nums">
                {filteredTraces.length}
              </Badge>
            </div>
            <CardDescription>
              Recorded single-run event streams from traces/*.jsonl
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {isLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : filteredTraces.length === 0 ? (
              <Empty className="py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <HistoryIcon />
                  </EmptyMedia>
                  <EmptyTitle>No past traces</EmptyTitle>
                  <EmptyDescription>
                    {q
                      ? "No traces match your search filter."
                      : "Run an analytical question in Chat to record a trace."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-2.5">
                {filteredTraces.map((trace) => {
                  const isActive = activeTraceId === trace.run_id
                  const enabledFlags = Object.entries(trace.flags ?? {})
                    .filter(([, v]) => Boolean(v))
                    .map(([k]) => k.replace(/^enable_/, ""))
                  return (
                    <div
                      key={trace.run_id}
                      className={`flex flex-col gap-2 rounded-lg border p-3 transition-colors ${
                        isActive
                          ? "border-emerald-500/50 bg-emerald-500/5"
                          : "border-border bg-card hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <p className="line-clamp-2 text-xs font-medium text-foreground">
                            {trace.question || "Recorded run"}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="font-mono">{trace.run_id}</span>
                            <span className="inline-flex items-center gap-1">
                              <ClockIcon className="size-3" />
                              {formatTimestamp(trace.timestamp)}
                            </span>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="xs"
                          variant={isActive ? "secondary" : "outline"}
                          onClick={() => onLoadTrace(trace)}
                        >
                          <PlayIcon data-icon="inline-start" />
                          <span>Replay</span>
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {trace.model && (
                          <Badge
                            variant="outline"
                            className="h-4 border-sky-500/30 bg-sky-500/10 px-1.5 font-mono text-[10px] text-sky-700 dark:text-sky-300"
                          >
                            {trace.model.split("/").pop()?.replace(":free", "")}
                          </Badge>
                        )}
                        {enabledFlags.map((flag) => (
                          <Badge
                            key={flag}
                            variant="outline"
                            className="h-4 px-1.5 font-mono text-[10px]"
                          >
                            {flag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Saved Conversations */}
        <Card>
          <CardHeader className="border-b">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareIcon className="size-4 text-blue-600 dark:text-blue-400" />
                <CardTitle className="text-sm">Saved Conversations</CardTitle>
              </div>
              <Badge variant="outline" className="font-mono text-xs tabular-nums">
                {filteredThreads.length}
              </Badge>
            </div>
            <CardDescription>
              Multi-turn LangGraph threads persisted in SQLite checkpoints
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {isLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : filteredThreads.length === 0 ? (
              <Empty className="py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageSquareIcon />
                  </EmptyMedia>
                  <EmptyTitle>No saved conversations</EmptyTitle>
                  <EmptyDescription>
                    {q
                      ? "No conversations match your search filter."
                      : "Multi-turn threads will appear here once started."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-2.5">
                {filteredThreads.map((th) => {
                  const isActive = activeThreadId === th.thread_id
                  return (
                    <div
                      key={th.thread_id}
                      className={`flex flex-col gap-2 rounded-lg border p-3 transition-colors ${
                        isActive
                          ? "border-blue-500/50 bg-blue-500/5"
                          : "border-border bg-card hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <p className="line-clamp-2 text-xs font-medium text-foreground">
                            {th.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="font-mono">{th.thread_id}</span>
                            <span className="inline-flex items-center gap-1">
                              <ClockIcon className="size-3" />
                              {formatTimestamp(th.updated_at)}
                            </span>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="xs"
                          variant={isActive ? "secondary" : "outline"}
                          onClick={() => onLoadThread(th)}
                        >
                          <PlayIcon data-icon="inline-start" />
                          <span>Open</span>
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="h-4 border-blue-500/30 bg-blue-500/10 px-1.5 font-mono text-[10px] text-blue-700 dark:text-blue-300"
                        >
                          {th.run_ids.length}{" "}
                          {th.run_ids.length === 1 ? "turn" : "turns"}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="h-4 px-1.5 font-mono text-[10px]"
                        >
                          {th.status}
                        </Badge>
                        {th.model && (
                          <Badge
                            variant="outline"
                            className="h-4 px-1.5 font-mono text-[10px]"
                          >
                            {th.model.split("/").pop()?.replace(":free", "")}
                          </Badge>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Clear all stored conversations and traces?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes all saved SQLite conversation threads,
              LangGraph checkpoints, and recorded JSONL trace/log files from
              disk. The Olist DuckDB dataset stays untouched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                setConfirmClearOpen(false)
                await onClearAll()
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Clear all history
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
