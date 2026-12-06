"use client"

import * as React from "react"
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
import { fetchRunLog } from "@/lib/backend"
import type { BackendMode, RunEvent } from "@/lib/types"
import {
  ChevronRightIcon,
  DatabaseIcon,
  FileCode2Icon,
  FolderIcon,
  TerminalSquareIcon,
} from "lucide-react"

interface FileNode {
  id: string
  name: string
  language?: string
  content?: string
  children?: FileNode[]
}

const WORKSPACE_TREE: FileNode[] = [
  {
    id: "dir-semantic",
    name: "semantic_layer",
    children: [
      {
        id: "file-metrics",
        name: "metrics.yaml",
        language: "yaml",
        content: `metrics:\n  revenue:\n    sql: "SUM(order_items.price)"\n    exclude_status: ["canceled", "unavailable"]\n    grain: order_item_id\n    guardrail: "Never join order_payments directly without pre-aggregating by order_id"`,
      },
      {
        id: "file-schema",
        name: "olist_relations.sql",
        language: "sql",
        content: `-- Verified 9-table star / snowflake grain\norders (order_id PK) -> order_items (order_id, order_item_id PK)\norders (order_id PK) -> order_payments (order_id FK, 1:N)\norders (order_id PK) -> order_reviews (order_id FK, 1:N)\norders (customer_id FK) -> customers (customer_id PK)`,
      },
    ],
  },
  {
    id: "dir-agent",
    name: "agent",
    children: [
      {
        id: "file-orchestrator",
        name: "orchestrator.py",
        language: "python",
        content: `def build_olist_agent(model_name: str, flags: AblationFlags):\n    # Deep Agents orchestrator with Schema, SQL, Critic & Plotter subagents\n    return create_deep_agent(\n        model=get_chat_model(model_name),\n        subagents=[schema_subagent, sql_subagent, critic_subagent],\n        interrupt_on={"ask_clarification": flags.enable_clarification},\n    )`,
      },
      {
        id: "file-db-tools",
        name: "tools/db_tools.py",
        language: "python",
        content: `def run_sql(query: str) -> dict:\n    assert_read_only(query)  # rejects DROP / DELETE / ALTER / INSERT\n    con = duckdb.connect(DUCKDB_PATH, read_only=True)\n    rows = con.execute(query).fetchmany(200)\n    return {"ok": True, "row_count": len(rows), "rows": rows}`,
      },
    ],
  },
  {
    id: "dir-runtime",
    name: "runtime_logs",
    children: [
      {
        id: "file-events",
        name: "run_events.jsonl",
        language: "json",
      },
      {
        id: "file-run-log",
        name: "run.log",
        language: "text",
      },
    ],
  },
]

function TreeNodeItem({
  node,
  selectedId,
  onSelect,
  depth = 0,
}: {
  node: FileNode
  selectedId: string
  onSelect: (node: FileNode) => void
  depth?: number
}) {
  const [open, setOpen] = React.useState(true)

  if (node.children && node.children.length > 0) {
    return (
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="group/button w-full justify-start font-mono text-xs"
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
            />
          }
        >
          <ChevronRightIcon
            data-icon="inline-start"
            className="transition-transform group-data-panel-open/button:rotate-90"
          />
          <FolderIcon data-icon="inline-start" className="text-muted-foreground" />
          <span className="truncate">{node.name}</span>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-0.5">
          {node.children.map((child) => (
            <TreeNodeItem
              key={child.id}
              node={child}
              selectedId={selectedId}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
        </CollapsibleContent>
      </Collapsible>
    )
  }

  const isSelected = node.id === selectedId
  const FileIcon = node.name.endsWith(".sql") ? DatabaseIcon : FileCode2Icon

  return (
    <Button
      type="button"
      variant={isSelected ? "secondary" : "ghost"}
      size="sm"
      onClick={() => onSelect(node)}
      className="w-full justify-start font-mono text-xs"
      style={{ paddingLeft: `${depth * 12 + 24}px` }}
    >
      <FileIcon data-icon="inline-start" className="text-muted-foreground" />
      <span className="truncate">{node.name}</span>
    </Button>
  )
}

function TerminalCodeView({
  code,
  language,
  title,
}: {
  code: string
  language: string
  title: string
}) {
  const lines = useHighlightedCode(code, language)

  return (
    <CodeBlock size="sm">
      <CodeBlockHeader>
        <CodeBlockTitle>
          <TerminalSquareIcon />
          <span>{title}</span>
        </CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent lineNumbers wrap className="max-h-72">
        {lines.map((line, i) => (
          <CodeBlockLine key={i}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

interface FileTreeTerminalProps {
  events: RunEvent[]
  runId?: string
  mode?: BackendMode
}

export function FileTreeTerminal({
  events,
  runId,
  mode = "sandbox",
}: FileTreeTerminalProps) {
  const [selectedNode, setSelectedNode] = React.useState<FileNode>(
    WORKSPACE_TREE[2].children![0]
  )
  const [logFilter, setLogFilter] = React.useState<
    "all" | "sql" | "subagent" | "error"
  >("all")
  const [terminalOpen, setTerminalOpen] = React.useState(true)
  const [liveLogText, setLiveLogText] = React.useState<string | null>(null)
  const [liveJsonlText, setLiveJsonlText] = React.useState<string | null>(null)

  const handleSelectNode = (node: FileNode) => {
    setSelectedNode(node)
    if (
      mode === "live" &&
      runId &&
      (node.id === "file-run-log" || node.id === "file-events") &&
      liveLogText === null
    ) {
      fetchRunLog(runId)
        .then((payload) => {
          setLiveLogText(payload.log)
          setLiveJsonlText(payload.jsonl)
        })
        .catch(() => {})
    }
  }

  const filteredEvents = React.useMemo(() => {
    if (logFilter === "all") return events
    if (logFilter === "sql") {
      return events.filter((e) => e.event_type === "sql_executed")
    }
    if (logFilter === "subagent") {
      return events.filter(
        (e) =>
          e.event_type === "subagent_started" ||
          e.event_type === "subagent_finished" ||
          e.event_type === "critic_verdict"
      )
    }
    return events.filter(
      (e) =>
        e.event_type === "error" ||
        (e.event_type === "sql_executed" && e.payload?.ok === false)
    )
  }, [events, logFilter])

  const renderedOutput = React.useMemo(() => {
    if (selectedNode.id === "file-run-log") {
      return {
        title: runId ? `${runId}.log` : "run.log",
        language: "text",
        content:
          liveLogText ??
          events
            .map(
              (ev) =>
                `[${ev.timestamp}] [${ev.actor}] ${ev.event_type}: ${JSON.stringify(ev.payload)}`
            )
            .join("\n"),
      }
    }

    if (selectedNode.id !== "file-events" && selectedNode.content) {
      return {
        title: selectedNode.name,
        language: selectedNode.language ?? "text",
        content: selectedNode.content,
      }
    }

    if (selectedNode.id === "file-events" && logFilter === "all" && liveJsonlText) {
      return {
        title: runId ? `${runId}.jsonl` : "run_events.jsonl",
        language: "json",
        content: liveJsonlText,
      }
    }

    const lines = filteredEvents.map((ev) => {
      const ts = ev.timestamp.split("T")[1]?.slice(0, 8) ?? ev.timestamp
      return `[${ts}] #${ev.seq} ${ev.actor} :: ${ev.event_type} ${JSON.stringify(ev.payload)}`
    })

    return {
      title: `run_events.jsonl (${filteredEvents.length} lines)`,
      language: "json",
      content:
        lines.length > 0
          ? lines.join("\n")
          : "// No events match current filter.",
    }
  }, [selectedNode, filteredEvents, liveLogText, liveJsonlText, events, runId, logFilter])

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 rounded-xl border bg-card p-3 md:grid-cols-[240px_1fr]">
      <div className="flex min-w-0 flex-col gap-1 border-b pb-3 md:border-r md:border-b-0 md:pr-3 md:pb-0">
        <span className="px-2 pb-1 text-xs font-medium text-muted-foreground">
          Workspace Files
        </span>
        {WORKSPACE_TREE.map((node) => (
          <TreeNodeItem
            key={node.id}
            node={node}
            selectedId={selectedNode.id}
            onSelect={handleSelectNode}
          />
        ))}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Trace>
          <TraceCollapsible open={terminalOpen} onOpenChange={setTerminalOpen}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TraceCollapsibleTrigger>
                <TraceLine>
                  <TraceIcon>
                    <TerminalSquareIcon />
                  </TraceIcon>
                  <TraceTitle>Terminal / Stream Output</TraceTitle>
                  <TraceDescription>{selectedNode.name}</TraceDescription>
                </TraceLine>
              </TraceCollapsibleTrigger>

              {selectedNode.id === "file-events" && (
                <ToggleGroup
                  variant="outline"
                  size="sm"
                  value={[logFilter]}
                  onValueChange={(values) => {
                    const next = values[0]
                    if (
                      next === "all" ||
                      next === "sql" ||
                      next === "subagent" ||
                      next === "error"
                    ) {
                      setLogFilter(next)
                    }
                  }}
                >
                  <ToggleGroupItem value="all">All</ToggleGroupItem>
                  <ToggleGroupItem value="sql">SQL</ToggleGroupItem>
                  <ToggleGroupItem value="subagent">Subagents</ToggleGroupItem>
                  <ToggleGroupItem value="error">Errors</ToggleGroupItem>
                </ToggleGroup>
              )}
            </div>

            <TraceCollapsibleContent>
              <TerminalCodeView
                code={renderedOutput.content}
                language={renderedOutput.language}
                title={renderedOutput.title}
              />
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
      </div>
    </div>
  )
}
