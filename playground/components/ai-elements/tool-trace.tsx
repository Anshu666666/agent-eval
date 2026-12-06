"use client"

import * as React from "react"
import { DownloadIcon } from "lucide-react"

export function downloadSqlResultCsv(result: SqlResultTable) {
  const cols = result.columns ?? []
  const rows = result.rows ?? []
  const escapeCell = (val: unknown) => {
    const s = val === null || val === undefined ? "" : String(val)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [
    cols.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ]
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${result.table_name || "query_result"}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ui/code-block"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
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
import { useHighlightedCode } from "@/hooks/use-highlighted-code"
import { fetchTableArtifact } from "@/lib/backend"
import type { BackendMode, SqlResultTable } from "@/lib/types"
import {
  AlertTriangleIcon,
  BarChart3Icon,
  CheckCircle2Icon,
  DatabaseIcon,
  PanelRightOpenIcon,
  SearchIcon,
  WrenchIcon,
} from "lucide-react"

export interface ToolTraceData {
  id: string
  toolName: string
  status: "running" | "done" | "error"
  args?: Record<string, unknown>
  outputPreview?: string
  elapsedMs?: number
  sqlResult?: SqlResultTable
  errorMessage?: string
}

function HighlightedSnippet({
  code,
  language,
  title,
  variant = "default",
}: {
  code: string
  language: string
  title: string
  variant?: "default" | "destructive"
}) {
  const lines = useHighlightedCode(code, language)

  return (
    <CodeBlock size="sm" variant={variant}>
      <CodeBlockHeader>
        <CodeBlockTitle>{title}</CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent lineNumbers wrap>
        {lines.map((line, i) => (
          <CodeBlockLine key={i}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

function SqlResultTableView({
  result,
  maxRows,
}: {
  result: SqlResultTable
  maxRows?: number
}) {
  const cols = result.columns ?? []
  const rows = result.rows ?? []
  const visibleRows = typeof maxRows === "number" ? rows.slice(0, maxRows) : rows

  if (cols.length === 0) return null

  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            {cols.map((col) => (
              <TableHead key={col} className="font-mono text-xs">
                {col}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleRows.map((row, rIdx) => (
            <TableRow key={rIdx}>
              {row.map((cell, cIdx) => (
                <TableCell key={cIdx} className="font-mono text-xs tabular-nums">
                  {cell === null || cell === undefined ? (
                    <span className="text-muted-foreground">NULL</span>
                  ) : (
                    String(cell)
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function ToolTrace({
  tool,
  mode = "sandbox",
  defaultOpen = false,
}: {
  tool: ToolTraceData
  mode?: BackendMode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const [fullArtifact, setFullArtifact] = React.useState<SqlResultTable | null>(
    null
  )
  const [loadingArtifact, setLoadingArtifact] = React.useState(false)

  const handleSheetOpenChange = (sheetOpen: boolean) => {
    if (
      !sheetOpen ||
      mode !== "live" ||
      !tool.sqlResult?.table_file ||
      fullArtifact ||
      loadingArtifact
    ) {
      return
    }
    setLoadingArtifact(true)
    fetchTableArtifact(tool.sqlResult.table_file)
      .then((data) => {
        if (data && typeof data === "object") {
          const parsed = data as Partial<SqlResultTable>
          if (Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) {
            setFullArtifact({
              ...tool.sqlResult!,
              columns: parsed.columns,
              rows: parsed.rows,
              row_count: parsed.row_count ?? parsed.rows.length,
            })
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingArtifact(false))
  }

  const sqlResult = tool.sqlResult
  const isError = tool.status === "error" || Boolean(sqlResult && !sqlResult.ok)
  const isRunning = tool.status === "running"

  const Icon = isError
    ? AlertTriangleIcon
    : tool.toolName.includes("sql") || sqlResult
      ? DatabaseIcon
      : tool.toolName.includes("chart") || tool.toolName.includes("plot")
        ? BarChart3Icon
        : tool.toolName.includes("table") || tool.toolName.includes("schema")
          ? SearchIcon
          : WrenchIcon

  const iconColorClass = isError
    ? "text-destructive"
    : tool.toolName.includes("sql") || sqlResult
      ? "text-emerald-600 dark:text-emerald-400"
      : tool.toolName.includes("chart") || tool.toolName.includes("plot")
        ? "text-teal-600 dark:text-teal-400"
        : tool.toolName.includes("table") || tool.toolName.includes("schema")
          ? "text-sky-600 dark:text-sky-400"
          : "text-amber-600 dark:text-amber-400"

  const titleText = sqlResult
    ? sqlResult.ok
      ? `Executed SQL (${sqlResult.row_count ?? sqlResult.rows?.length ?? 0} rows)`
      : `SQL error: ${sqlResult.error ?? "query rejected"}`
    : isRunning
      ? `Running ${tool.toolName}…`
      : isError
        ? `Tool failed: ${tool.toolName}`
        : `Called ${tool.toolName}`

  const descriptionParts: string[] = []
  const duration = sqlResult?.elapsed_ms ?? tool.elapsedMs
  if (typeof duration === "number" && duration > 0) {
    descriptionParts.push(`${duration} ms`)
  }
  if (sqlResult?.row_count !== undefined && sqlResult.ok) {
    descriptionParts.push(`${sqlResult.row_count} rows`)
  }

  const formattedArgs =
    !sqlResult && tool.args && Object.keys(tool.args).length > 0
      ? JSON.stringify(tool.args, null, 2)
      : ""

  const hasSheetData = Boolean(
    sqlResult && sqlResult.columns && sqlResult.columns.length > 0
  )

  return (
    <Trace
      id={sqlResult?.table_name ? `thought-table-${sqlResult.table_name}` : undefined}
      className={
        sqlResult
          ? `w-full max-w-2xl rounded-lg border px-2.5 py-1.5 ${
              isError
                ? "border-destructive/30 bg-destructive/[0.04]"
                : "border-emerald-500/20 bg-emerald-500/[0.03]"
            }`
          : "w-full"
      }
    >
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine
            status={isError ? "error" : isRunning ? "running" : undefined}
          >
            <TraceIcon>
              {isRunning ? (
                <Spinner className="text-amber-500" />
              ) : (
                <Icon className={iconColorClass} />
              )}
            </TraceIcon>
            <TraceTitle>{titleText}</TraceTitle>
            {descriptionParts.length > 0 && (
              <TraceDescription>{descriptionParts.join(" · ")}</TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent>
          <div className="flex flex-col gap-2.5">
            {sqlResult ? (
              <>
                <HighlightedSnippet
                  code={sqlResult.sql}
                  language="sql"
                  title="DuckDB SQL"
                  variant={sqlResult.ok ? "default" : "destructive"}
                />

                {sqlResult.error && (
                  <p className="text-xs font-medium text-destructive">
                    {sqlResult.error}
                  </p>
                )}

                {hasSheetData && (
                  <div className="flex flex-col gap-2">
                    <SqlResultTableView result={sqlResult} maxRows={4} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        Showing up to 4 of {sqlResult.row_count ?? sqlResult.rows?.length ?? 0} rows
                        {sqlResult.table_file ? ` · ${sqlResult.table_file}` : ""}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => downloadSqlResultCsv(fullArtifact ?? sqlResult)}
                        >
                          <DownloadIcon data-icon="inline-start" />
                          <span>CSV</span>
                        </Button>
                        <Sheet onOpenChange={handleSheetOpenChange}>
                        <SheetTrigger
                          render={
                            <Button type="button" variant="outline" size="xs" />
                          }
                        >
                          <PanelRightOpenIcon data-icon="inline-start" />
                          <span>Open full output in Sheet</span>
                        </SheetTrigger>
                        <SheetContent side="right" className="w-full sm:max-w-2xl">
                          <SheetHeader>
                            <div className="flex items-center gap-2">
                              <SheetTitle>SQL Output Inspector</SheetTitle>
                              <Badge variant="secondary">
                                {(fullArtifact ?? sqlResult).row_count ??
                                  (fullArtifact ?? sqlResult).rows?.length ??
                                  0}{" "}
                                rows
                              </Badge>
                              {typeof sqlResult.elapsed_ms === "number" && (
                                <Badge variant="outline" className="tabular-nums">
                                  {sqlResult.elapsed_ms} ms
                                </Badge>
                              )}
                              {loadingArtifact && <Spinner />}
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                className="ml-auto"
                                onClick={() => downloadSqlResultCsv(fullArtifact ?? sqlResult)}
                              >
                                <DownloadIcon data-icon="inline-start" />
                                <span>Download CSV</span>
                              </Button>
                            </div>
                            <SheetDescription>
                              Read-only DuckDB query output and complete tabular artifact.
                            </SheetDescription>
                          </SheetHeader>

                          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
                            <HighlightedSnippet
                              code={sqlResult.sql}
                              language="sql"
                              title="Executed Query"
                            />
                            <SqlResultTableView
                              result={fullArtifact ?? sqlResult}
                            />
                          </div>
                        </SheetContent>
                      </Sheet>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                {formattedArgs && (
                  <HighlightedSnippet
                    code={formattedArgs}
                    language="json"
                    title="Input Arguments"
                  />
                )}
                {tool.outputPreview && (
                  <HighlightedSnippet
                    code={tool.outputPreview}
                    language={
                      tool.outputPreview.trim().startsWith("{") ? "json" : "text"
                    }
                    title="Tool Output"
                    variant={isError ? "destructive" : "default"}
                  />
                )}
                {tool.errorMessage && (
                  <p className="text-xs text-destructive">{tool.errorMessage}</p>
                )}
                {!formattedArgs && !tool.outputPreview && !tool.errorMessage && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CheckCircle2Icon className="size-3.5" />
                    <span>Completed without additional payload.</span>
                  </div>
                )}
              </>
            )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
