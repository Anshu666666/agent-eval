"use client"

import * as React from "react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
} from "@/components/ui/message"
import { toast } from "@/components/ui/toast"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { ChainOfThought } from "@/components/ai-elements/chain-of-thought"
import { CheckpointDivider } from "@/components/ai-elements/checkpoint-divider"
import { ClarificationQuestionnaire } from "@/components/ai-elements/clarification-questionnaire"
import { ConfirmationCard } from "@/components/ai-elements/confirmation-card"
import { FileTreeTerminal } from "@/components/ai-elements/file-tree-terminal"
import type { CitationItem } from "@/components/ai-elements/inline-citation"
import { MarkdownAnswer } from "@/components/ai-elements/markdown-answer"
import { PlanQueue, type PlanTodoItem } from "@/components/ai-elements/plan-queue"
import { PlotlyChartCard } from "@/components/ai-elements/plotly-chart-card"
import { Sources, type VerifiedSourceItem } from "@/components/ai-elements/sources"
import { downloadSqlResultCsv } from "@/components/ai-elements/tool-trace"
import { DownloadIcon, Maximize2Icon, Minimize2Icon, TableIcon } from "lucide-react"
import type {
  BackendMode,
  ChatTurn,
  SqlResultTable,
  TableMeta,
} from "@/lib/types"
import {
  BotIcon,
  CheckIcon,
  CopyIcon,
  PencilIcon,
  RotateCcwIcon,
  TerminalSquareIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  UserIcon,
} from "lucide-react"

interface MessageTurnProps {
  turn: ChatTurn
  mode: BackendMode
  isBusy: boolean
  tables?: TableMeta[]
  onAnswerClarification: (turnId: string, answer: string) => void
  onApprovalDecision: (turnId: string, decision: "approved" | "denied" | "approval-requested") => void
  onRestoreCheckpoint: (turn: ChatTurn) => void
  onRetryTurn: (question: string) => void
  onEditPrompt: (question: string) => void
  onFeedback: (turnId: string, value: "like" | "dislike") => void
  onInspectSource?: (tableOrCitation: string) => void
}

function extractSourcesAndPlots(turn: ChatTurn) {
  const sources: VerifiedSourceItem[] = []
  const seenTables = new Set<string>()
  const plots: { plotFile?: string; html?: string; title: string }[] = []

  const knownTables = [
    "orders",
    "order_items",
    "order_payments",
    "order_reviews",
    "customers",
    "sellers",
    "products",
    "product_category_name_translation",
    "geolocation",
  ]

  for (const ev of turn.events) {
    if (ev.event_type === "sql_executed") {
      const payload = ev.payload as unknown as SqlResultTable
      if (payload.ok) {
        for (const tbl of knownTables) {
          if (payload.sql.includes(tbl) && !seenTables.has(tbl)) {
            seenTables.add(tbl)
            sources.push({
              id: `tbl-${tbl}`,
              title: `DuckDB table: ${tbl}`,
              kind: "table",
              subtitle: "Read-only verified relation",
              tableName: tbl,
            })
          }
        }
        if (payload.table_file) {
          sources.push({
            id: `art-${ev.seq}`,
            title: `Artifact: ${payload.table_file}`,
            kind: "artifact",
            subtitle: `${payload.row_count ?? 0} rows`,
            artifactFile: payload.table_file,
          })
        }
      }
    } else if (ev.event_type === "plot_generated") {
      const plotFile = ev.payload?.plot_file
        ? String(ev.payload.plot_file)
        : undefined
      const html = ev.payload?.html ? String(ev.payload.html) : undefined
      const title = String(ev.payload?.title ?? "Generated Chart")
      if (plotFile || html) {
        plots.push({ plotFile, html, title })
        sources.push({
          id: `plot-${ev.seq}`,
          title: `Chart: ${title}`,
          kind: "plot",
          subtitle: plotFile ?? "Interactive Plotly HTML",
        })
      }
    }
  }

  const semanticUsed =
    Boolean(turn.flags?.enable_semantic_layer) ||
    turn.events.some(
      (e) =>
        e.event_type === "run_started" &&
        Boolean((e.payload?.flags as Record<string, unknown> | undefined)?.enable_semantic_layer)
    )

  if (semanticUsed && sources.length > 0) {
    sources.unshift({
      id: "metric-yaml",
      title: "semantic_layer/metrics.yaml",
      kind: "metric",
      subtitle: "Verified business rules",
    })
  }

  return { sources, plots }
}

export function MessageTurn({
  turn,
  mode,
  isBusy,
  tables = [],
  onAnswerClarification,
  onApprovalDecision,
  onRestoreCheckpoint,
  onRetryTurn,
  onEditPrompt,
  onFeedback,
  onInspectSource,
}: MessageTurnProps) {
  const [copiedAnswer, setCopiedAnswer] = React.useState(false)
  const [showLogs, setShowLogs] = React.useState(false)
  const [cotOpen, setCotOpen] = React.useState<boolean | undefined>(undefined)
  const [highlightedTable, setHighlightedTable] = React.useState<string | null>(null)
  const [sheetExpanded, setSheetExpanded] = React.useState(false)

  const { sources, plots } = React.useMemo(
    () => extractSourcesAndPlots(turn),
    [turn]
  )

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedAnswer(true)
      toast.add({
        title: "Copied to clipboard",
        type: "success",
      })
      setTimeout(() => setCopiedAnswer(false), 1800)
    } catch {
      toast.add({
        title: "Copy failed",
        description: "Clipboard permission is unavailable in this browser.",
        type: "error",
      })
    }
  }

  const handleInspectCitation = (citation: CitationItem) => {
    onInspectSource?.(citation.sourceName)
  }

  return (
    <MessageGroup className="gap-5">
      {/* User Message */}
      <Message align="end">
        <MessageAvatar className="size-8 min-w-0 shrink-0 self-start bg-transparent group-has-data-[slot=message-footer]/message:translate-y-0">
          <Avatar>
            <AvatarFallback className="bg-sky-500/15 text-sky-700 dark:text-sky-300">
              <UserIcon className="size-4" />
            </AvatarFallback>
          </Avatar>
        </MessageAvatar>
        <MessageContent>
          <Bubble variant="muted" align="end">
            <BubbleContent>{turn.question}</BubbleContent>
          </Bubble>
          <MessageFooter className="gap-1">
            {turn.model && (
              <span className="font-mono text-[11px]">
                {turn.model.split("/").pop()?.replace(":free", "")}
              </span>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    disabled={isBusy}
                    onClick={() => onEditPrompt(turn.question)}
                    aria-label="Edit prompt in composer"
                  />
                }
              >
                <PencilIcon />
              </TooltipTrigger>
              <TooltipContent>Edit in composer</TooltipContent>
            </Tooltip>
          </MessageFooter>
        </MessageContent>
      </Message>

      {/* Assistant Message */}
      <Message align="start">
        <MessageAvatar className="size-8 min-w-0 shrink-0 self-start bg-transparent group-has-data-[slot=message-footer]/message:translate-y-0">
          <Avatar>
            <AvatarFallback className="bg-teal-600 text-white dark:bg-teal-500">
              <BotIcon className="size-4" />
            </AvatarFallback>
          </Avatar>
        </MessageAvatar>
        <MessageContent className="gap-3">
          {/* Live Execution Plan Checklist (from write_todos / plan_updated) */}
          {(() => {
            let latestTodos: PlanTodoItem[] = []
            for (const ev of turn.events) {
              if (ev.event_type === "plan_updated" && Array.isArray(ev.payload.todos)) {
                latestTodos = (ev.payload.todos as Array<Record<string, unknown>>).map((t) => ({
                  content: String(t.content ?? ""),
                  status:
                    t.status === "completed" || t.status === "in_progress"
                      ? t.status
                      : "pending",
                }))
              }
            }
            if (latestTodos.length === 0) return null
            return (
              <PlanQueue
                todos={latestTodos}
                isRunning={turn.status === "running"}
              />
            )
          })()}

          {/* AI Element: Chain of Thought (Reasoning + Plan/Queue + Tasks + Subagents + Tools + StackTrace) */}
          <ChainOfThought
            events={turn.events}
            status={turn.status}
            elapsedMs={turn.elapsed_ms}
            mode={mode}
            open={cotOpen}
            onOpenChange={setCotOpen}
          />

          {/* AI Element: Confirmation (Tool Approval Gate) */}
          {turn.approval && (
            <ConfirmationCard
              approval={turn.approval}
              onApprove={() => onApprovalDecision(turn.id, "approved")}
              onDeny={() => onApprovalDecision(turn.id, "denied")}
              onReset={() => onApprovalDecision(turn.id, "approval-requested")}
            />
          )}

          {/* Clarification Questionnaire (Interrupt HITL) */}
          {turn.status === "interrupted" && turn.interrupt_question && (
            <ClarificationQuestionnaire
              question={turn.interrupt_question}
              options={turn.interrupt_options}
              disabled={isBusy}
              onSubmit={(answer) => onAnswerClarification(turn.id, answer)}
            />
          )}

          {/* Promoted Result Tables (compact square cards) */}
          {(() => {
            const selectedNames = new Set<string>()
            for (const ev of turn.events) {
              if (ev.event_type === "result_tables_selected" && Array.isArray(ev.payload.tables)) {
                for (const t of ev.payload.tables) {
                  if (typeof t === "string" && t.trim()) selectedNames.add(t.trim())
                }
              }
            }
            if (selectedNames.size === 0) return null
            const resultTables: SqlResultTable[] = []
            for (const ev of turn.events) {
              if (ev.event_type === "sql_executed") {
                const p = ev.payload as unknown as SqlResultTable
                if (p.ok && p.table_name && selectedNames.has(p.table_name)) {
                  resultTables.push(p)
                }
              }
            }
            if (resultTables.length === 0) return null
            return (
              <div className="flex flex-wrap gap-2.5">
                {resultTables.map((tbl, idx) => {
                  const name = tbl.table_name || `result_${idx + 1}`
                  const isHighlighted = highlightedTable === name
                  return (
                    <Sheet key={`${name}-${idx}`}>
                      <SheetTrigger
                        render={
                          <button
                            id={`result-table-${name}`}
                            type="button"
                            className={`flex size-28 flex-col justify-between rounded-xl border bg-card p-2.5 text-left transition-all duration-300 hover:border-blue-500/50 hover:bg-accent/40 ${
                              isHighlighted
                                ? "scale-[1.04] border-blue-500 ring-2 ring-blue-500 ring-offset-2 ring-offset-background shadow-lg shadow-blue-500/25"
                                : "border-border/70"
                            }`}
                          />
                        }
                      >
                        <div className="flex items-center justify-between gap-1">
                          <TableIcon className="size-4 text-blue-500" />
                          <Badge variant="secondary" className="px-1.5 py-0 text-[10px] tabular-nums">
                            {tbl.row_count ?? tbl.rows?.length ?? 0}r
                          </Badge>
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-medium text-foreground">
                            {name}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {tbl.columns?.length ?? 0} cols
                          </div>
                        </div>
                      </SheetTrigger>
                      <SheetContent
                        side="right"
                        className={
                          sheetExpanded
                            ? "w-[96vw] sm:max-w-[96vw]"
                            : "w-[85vw] sm:max-w-4xl"
                        }
                      >
                        <SheetHeader className="pr-10">
                          <div className="flex flex-wrap items-center gap-2">
                            <SheetTitle className="font-mono">{name}</SheetTitle>
                            <Badge variant="secondary">
                              {tbl.row_count ?? tbl.rows?.length ?? 0} rows
                            </Badge>
                            <div className="ml-auto flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => setSheetExpanded((prev) => !prev)}
                                title={sheetExpanded ? "Restore width" : "Expand to full width"}
                              >
                                {sheetExpanded ? (
                                  <Minimize2Icon data-icon="inline-start" />
                                ) : (
                                  <Maximize2Icon data-icon="inline-start" />
                                )}
                                <span>{sheetExpanded ? "Shrink" : "Expand"}</span>
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => downloadSqlResultCsv(tbl)}
                              >
                                <DownloadIcon data-icon="inline-start" />
                                <span>Download CSV</span>
                              </Button>
                            </div>
                          </div>
                          <SheetDescription>
                            Promoted Result Table from DuckDB query.
                          </SheetDescription>
                        </SheetHeader>
                        <div className="mt-4 overflow-auto px-4 pb-4">
                          <table className="w-full border-collapse text-xs">
                            <thead>
                              <tr className="border-b">
                                {(tbl.columns ?? []).map((col) => (
                                  <th key={col} className="px-2 py-1.5 text-left font-mono font-medium text-muted-foreground">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {(tbl.rows ?? []).map((row, rIdx) => (
                                <tr key={rIdx} className="border-b border-border/40">
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-2 py-1 font-mono tabular-nums">
                                      {cell === null || cell === undefined ? "NULL" : String(cell)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </SheetContent>
                    </Sheet>
                  )
                })}
              </div>
            )
          })()}

          {/* Verified Markdown Answer + Inline Citations */}
          {turn.answer && (
            <Bubble variant="ghost" className="w-full max-w-full animate-in fade-in-0 duration-300">
              <BubbleContent>
                <MarkdownAnswer
                  content={turn.answer}
                  tables={tables}
                  onInspectCitation={handleInspectCitation}
                  onSelectTableRef={(tableName) => {
                    const resultEl = document.getElementById(`result-table-${tableName}`)
                    if (resultEl) {
                      resultEl.scrollIntoView({ behavior: "smooth", block: "center" })
                      setHighlightedTable(tableName)
                      setTimeout(() => setHighlightedTable(null), 2000)
                      return
                    }
                    setCotOpen(true)
                    setTimeout(() => {
                      const thoughtEl = document.getElementById(`thought-table-${tableName}`)
                      if (thoughtEl) {
                        thoughtEl.scrollIntoView({ behavior: "smooth", block: "center" })
                        thoughtEl.classList.add(
                          "ring-2",
                          "ring-amber-400",
                          "border-amber-400",
                          "shadow-lg",
                          "shadow-amber-500/20",
                          "rounded-lg"
                        )
                        setTimeout(() => {
                          thoughtEl.classList.remove(
                            "ring-2",
                            "ring-amber-400",
                            "border-amber-400",
                            "shadow-lg",
                            "shadow-amber-500/20",
                            "rounded-lg"
                          )
                        }, 2000)
                      }
                    }, 120)
                  }}
                />
              </BubbleContent>
            </Bubble>
          )}

          {/* Plot Artifacts */}
          {plots.map((plot, idx) => (
            <PlotlyChartCard
              key={plot.plotFile ?? `plot-${idx}`}
              title={plot.title}
              plotFile={plot.plotFile}
              html={plot.html}
              mode={mode}
            />
          ))}

          {/* AI Element: Sources */}
          {sources.length > 0 && (
            <Sources
              sources={sources}
              onSelectSource={(src) => {
                const name = src.tableName ?? src.artifactFile ?? src.title
                const resultEl = document.getElementById(`result-table-${name}`)
                if (resultEl) {
                  resultEl.scrollIntoView({ behavior: "smooth", block: "center" })
                  setHighlightedTable(name)
                  setTimeout(() => setHighlightedTable(null), 2000)
                  return
                }
                const thoughtEl = document.getElementById(`thought-table-${name}`)
                if (thoughtEl || src.kind === "artifact") {
                  setCotOpen(true)
                  setTimeout(() => {
                    const el = document.getElementById(`thought-table-${name}`)
                    if (el) {
                      el.scrollIntoView({ behavior: "smooth", block: "center" })
                      el.classList.add(
                        "ring-2",
                        "ring-amber-400",
                        "border-amber-400",
                        "shadow-lg",
                        "shadow-amber-500/20",
                        "rounded-lg"
                      )
                      setTimeout(() => {
                        el.classList.remove(
                          "ring-2",
                          "ring-amber-400",
                          "border-amber-400",
                          "shadow-lg",
                          "shadow-amber-500/20",
                          "rounded-lg"
                        )
                      }, 2000)
                      return
                    }
                    onInspectSource?.(name)
                  }, 120)
                  return
                }
                onInspectSource?.(name)
              }}
            />
          )}

          {/* Expandable FileTree + Terminal Inspector */}
          {showLogs && turn.events.length > 0 && (
            <FileTreeTerminal
              events={turn.events}
              runId={turn.run_id}
              mode={mode}
            />
          )}

          {/* Message Actions Footer */}
          {(turn.answer || turn.events.length > 0) && (
            <MessageFooter className="gap-1 px-0">
              {turn.answer && (
                <>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleCopy(turn.answer)}
                          aria-label="Copy answer"
                        />
                      }
                    >
                      {copiedAnswer ? <CheckIcon /> : <CopyIcon />}
                    </TooltipTrigger>
                    <TooltipContent>Copy response</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant={
                            turn.feedback === "like" ? "secondary" : "ghost"
                          }
                          size="icon-xs"
                          onClick={() => onFeedback(turn.id, "like")}
                          aria-label="Helpful answer"
                        />
                      }
                    >
                      <ThumbsUpIcon />
                    </TooltipTrigger>
                    <TooltipContent>Helpful</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant={
                            turn.feedback === "dislike" ? "secondary" : "ghost"
                          }
                          size="icon-xs"
                          onClick={() => onFeedback(turn.id, "dislike")}
                          aria-label="Unhelpful answer"
                        />
                      }
                    >
                      <ThumbsDownIcon />
                    </TooltipTrigger>
                    <TooltipContent>Needs improvement</TooltipContent>
                  </Tooltip>
                </>
              )}

              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      disabled={isBusy}
                      onClick={() => onRetryTurn(turn.question)}
                      aria-label="Re-run query"
                    />
                  }
                >
                  <RotateCcwIcon />
                </TooltipTrigger>
                <TooltipContent>Retry query</TooltipContent>
              </Tooltip>

              {turn.events.length > 0 && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant={showLogs ? "secondary" : "ghost"}
                        size="xs"
                        onClick={() => setShowLogs((prev) => !prev)}
                      />
                    }
                  >
                    <TerminalSquareIcon data-icon="inline-start" />
                    <span>{showLogs ? "Hide Terminal" : "Terminal & Files"}</span>
                  </TooltipTrigger>
                  <TooltipContent>
                    Inspect raw JSONL logs &amp; workspace files
                  </TooltipContent>
                </Tooltip>
              )}
            </MessageFooter>
          )}
        </MessageContent>
      </Message>

      {turn.checkpoint_label && turn.status !== "running" && (
        <CheckpointDivider
          label={turn.checkpoint_label}
          onRestore={() => onRestoreCheckpoint(turn)}
          disabled={isBusy}
        />
      )}
    </MessageGroup>
  )
}
