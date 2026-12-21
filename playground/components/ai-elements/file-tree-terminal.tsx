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
import {
  fetchRunContext,
  fetchRunLog,
  type RunContextSummary,
} from "@/lib/backend"
import type { BackendMode, RunEvent } from "@/lib/types"
import {
  ChevronRightIcon,
  FileCode2Icon,
  FileJsonIcon,
  FolderIcon,
  TerminalSquareIcon,
} from "lucide-react"

interface FileNode {
  id: string
  name: string
  language?: string
  children?: FileNode[]
}

const WORKSPACE_TREE: FileNode[] = [
  {
    id: "dir-context",
    name: "context",
    children: [
      {
        id: "file-metrics",
        name: "metrics.yaml",
        language: "yaml",
      },
      {
        id: "file-attached-schemas",
        name: "attached_schemas.json",
        language: "json",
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
  const FileIcon = node.name.endsWith(".json") ? FileJsonIcon : FileCode2Icon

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
  context?: RunContextSummary | null
}

export function FileTreeTerminal({
  events,
  runId,
  mode = "sandbox",
  context: externalContext,
}: FileTreeTerminalProps) {
  const [selectedNode, setSelectedNode] = React.useState<FileNode>(
    WORKSPACE_TREE[1].children![0]
  )
  const [logFilter, setLogFilter] = React.useState<
    "all" | "sql" | "subagent" | "error"
  >("all")
  const [terminalOpen, setTerminalOpen] = React.useState(true)
  const [liveLogText, setLiveLogText] = React.useState<string | null>(null)
  const [liveJsonlText, setLiveJsonlText] = React.useState<string | null>(null)
  const [fetchedContext, setFetchedContext] =
    React.useState<RunContextSummary | null>(null)

  // Reset cached per-run payloads whenever runId changes
  React.useEffect(() => {
    setLiveLogText(null)
    setLiveJsonlText(null)
    setFetchedContext(null)
  }, [runId])

  const effectiveContext =
    externalContext !== undefined ? externalContext : fetchedContext

  // Load real run context when user inspects context files and no external context was supplied
  React.useEffect(() => {
    if (
      mode !== "live" ||
      !runId ||
      externalContext !== undefined ||
      fetchedContext !== null ||
      (selectedNode.id !== "file-metrics" &&
        selectedNode.id !== "file-attached-schemas")
    ) {
      return
    }
    const controller = new AbortController()
    fetchRunContext(runId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setFetchedContext(data)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [mode, runId, externalContext, fetchedContext, selectedNode.id])

  // Load real run.log / jsonl when inspecting runtime logs
  React.useEffect(() => {
    if (
      mode !== "live" ||
      !runId ||
      liveLogText !== null ||
      (selectedNode.id !== "file-run-log" && selectedNode.id !== "file-events")
    ) {
      return
    }
    let cancelled = false
    fetchRunLog(runId)
      .then((payload) => {
        if (!cancelled) {
          setLiveLogText(payload.log)
          setLiveJsonlText(payload.jsonl)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [mode, runId, liveLogText, selectedNode.id])

  const handleSelectNode = (node: FileNode) => {
    setSelectedNode(node)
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
    if (selectedNode.id === "file-metrics") {
      if (mode !== "live" || !runId) {
        return {
          title: "semantic_layer/metrics.yaml",
          language: "yaml",
          content:
            "# Connect to the live backend with a run_id to inspect the real metrics.yaml injected into the agent.",
        }
      }
      if (!effectiveContext) {
        return {
          title: "semantic_layer/metrics.yaml",
          language: "yaml",
          content: "# Loading run context...",
        }
      }
      if (!effectiveContext.semantic_enabled) {
        return {
          title: "semantic_layer/metrics.yaml (disabled)",
          language: "yaml",
          content:
            "# Semantic layer was DISABLED for this run (enable_semantic_layer=false).\n# The orchestrator and sql_writer did NOT receive metrics.yaml.",
        }
      }
      return {
        title: `${effectiveContext.semantic_path} (current file on disk)`,
        language: "yaml",
        content:
          effectiveContext.semantic_yaml ||
          "# metrics.yaml file is empty or not found on disk.",
      }
    }

    if (selectedNode.id === "file-attached-schemas") {
      if (mode !== "live" || !runId) {
        return {
          title: "attached_schemas.json",
          language: "json",
          content: JSON.stringify(
            {
              note: "Connect to the live backend with a run_id to inspect the exact DuckDB schemas attached to subagents.",
            },
            null,
            2
          ),
        }
      }
      if (!effectiveContext) {
        return {
          title: "attached_schemas.json",
          language: "json",
          content: JSON.stringify({ status: "loading" }, null, 2),
        }
      }
      const payload = {
        subagent_attachments: effectiveContext.subagent_attachments,
        available_tables: effectiveContext.available_tables,
        attached_schemas: effectiveContext.attached_schemas,
      }
      return {
        title:
          effectiveContext.subagent_attachments.length === 0
            ? "attached_schemas.json (no subagent invoked)"
            : "attached_schemas.json",
        language: "json",
        content: JSON.stringify(payload, null, 2),
      }
    }

    if (selectedNode.id === "file-run-log") {
      return {
        title: runId ? `${runId}.log` : "run.log",
        language: "text",
        content:
          liveLogText ??
          (events.length > 0
            ? events
                .map(
                  (ev) =>
                    `[${ev.timestamp}] [${ev.actor}] ${ev.event_type}: ${JSON.stringify(ev.payload)}`
                )
                .join("\n")
            : "# No log lines recorded yet."),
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
  }, [
    selectedNode,
    filteredEvents,
    liveLogText,
    liveJsonlText,
    events,
    runId,
    logFilter,
    mode,
    effectiveContext,
  ])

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
