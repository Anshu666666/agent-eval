"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { LayersIcon, SparklesIcon } from "lucide-react"

interface ReplacementRow {
  element: string
  group: "AI Element" | "Base Component"
  previousCustom: string
  shadcnReplacement: string
  whereUsed: string
}

const REPLACEMENT_MAP: ReplacementRow[] = [
  {
    element: "Chain of Thought",
    group: "AI Element",
    previousCustom: "Monolithic SubagentStep accordion + custom divs",
    shadcnReplacement: "Trace + TraceCollapsible + PlanQueue + TaskTrace + SubagentTrace",
    whereUsed: "Every assistant MessageTurn",
  },
  {
    element: "Chat & Scroller",
    group: "AI Element",
    previousCustom: "Manual div overflow-y-auto + raw ScrollArea",
    shadcnReplacement: "MessageScrollerProvider + MessageScrollerViewport + Motion MessageScrollerItem",
    whereUsed: "Main Chat Workspace",
  },
  {
    element: "Checkpoint",
    group: "AI Element",
    previousCustom: "Custom Separator + raw pill Button",
    shadcnReplacement: "Marker (variant='separator') + MarkerIcon + MarkerContent + AlertDialog confirm",
    whereUsed: "Turn restore markers in MessageTurn",
  },
  {
    element: "Confirmation",
    group: "AI Element",
    previousCustom: "Not implemented in playground/",
    shadcnReplacement: "Item (variant='outline') Deny/Approve -> TraceLine post-decision",
    whereUsed: "Turn #2 SQL Fan-Out Approval Gate",
  },
  {
    element: "Context",
    group: "AI Element",
    previousCustom: "Popover button on top right",
    shadcnReplacement: "HoverCard + HoverCardTrigger(delay=10) + SVG ring + Progress bar",
    whereUsed: "Workspace Header (ContextMeter)",
  },
  {
    element: "File Tree",
    group: "AI Element",
    previousCustom: "Raw button list inside custom drawer",
    shadcnReplacement: "Collapsible + Button(variant='ghost') with group-data-panel-open chevron rotation",
    whereUsed: "MessageTurn -> Terminal & Files",
  },
  {
    element: "Inline Citation",
    group: "AI Element",
    previousCustom: "Non-focusable <span> HoverCard trigger",
    shadcnReplacement: "HoverCard + focusable Button(variant='secondary', size='xs') + source quote",
    whereUsed: "MarkdownAnswer [1] [2] [3] tokens",
  },
  {
    element: "Message",
    group: "AI Element",
    previousCustom: "Custom message wrappers & raw icon buttons",
    shadcnReplacement: "Message + MessageAvatar + Bubble + MessageHeader + Tooltip MessageFooter",
    whereUsed: "User & Assistant chat turns",
  },
  {
    element: "Model Selector",
    group: "AI Element",
    previousCustom: "<Select> dropdown pinned in header",
    shadcnReplacement: "Two DropdownMenu radio groups (Model + Effort) inside PromptInput InputGroupAddon",
    whereUsed: "PromptInput composer toolbar",
  },
  {
    element: "Plan & Queue",
    group: "AI Element",
    previousCustom: "Raw divs + Badge list in plan-panel.tsx",
    shadcnReplacement: "TraceCollapsible ('X of Y done' + Progress) + Queue ('N to do' / 'M completed')",
    whereUsed: "ChainOfThought -> PlanQueue",
  },
  {
    element: "Prompt Input",
    group: "AI Element",
    previousCustom: "Custom border container + Textarea",
    shadcnReplacement: "InputGroup + AttachmentGroup + InputGroupTextarea + ModelSelector + Send/Stop",
    whereUsed: "Bottom Chat Composer",
  },
  {
    element: "Reasoning",
    group: "AI Element",
    previousCustom: "Collapsible with inline opacity styles",
    shadcnReplacement: "TraceCollapsible controlled by isRunning ('Thinking' shimmer -> 'Thought Xs')",
    whereUsed: "ChainOfThought -> Reasoning",
  },
  {
    element: "Sources",
    group: "AI Element",
    previousCustom: "Badge pill list below answer",
    shadcnReplacement: "TraceCollapsible ('Used N sources') with nested TraceLine table/metric links",
    whereUsed: "Bottom of Assistant MessageTurn",
  },
  {
    element: "Stack Trace",
    group: "AI Element",
    previousCustom: "Raw bg-zinc-950 <pre> block",
    shadcnReplacement: "TraceLine(status='error') + parsed app frames + collapsible framework frames + CodeBlock",
    whereUsed: "Error events & TestResults failures",
  },
  {
    element: "Subagent",
    group: "AI Element",
    previousCustom: "Manual indented card with custom slate colors",
    shadcnReplacement: "TraceCollapsible(keepMounted) + Badge(tools/verdict) + nested ToolTrace",
    whereUsed: "ChainOfThought -> SubagentTrace",
  },
  {
    element: "Suggestion",
    group: "AI Element",
    previousCustom: "flex-wrap button grid with custom span tags",
    shadcnReplacement: "Horizontal scroll-fade-x strip of Button(variant='outline', size='sm')",
    whereUsed: "Empty state & above PromptInput",
  },
  {
    element: "Task",
    group: "AI Element",
    previousCustom: "Flat tool list with no phase grouping",
    shadcnReplacement: "TraceCollapsible grouping Schema Inspection, SQL Execution & Charting tasks",
    whereUsed: "ChainOfThought -> TaskTrace",
  },
  {
    element: "Terminal",
    group: "AI Element",
    previousCustom: "bg-zinc-950 terminal with fake macOS red/yellow/green dots",
    shadcnReplacement: "TraceCollapsible + CodeBlock(size='sm', lineNumbers) + ToggleGroup filter",
    whereUsed: "FileTreeTerminal JSONL log viewer",
  },
  {
    element: "Test Results",
    group: "AI Element",
    previousCustom: "Hand-coded card list in evals-panel.tsx",
    shadcnReplacement: "Nested TraceCollapsible suites with summary counts & destructive CodeBlock errors",
    whereUsed: "Evals & Tests tab",
  },
  {
    element: "Tool & Sheet",
    group: "AI Element",
    previousCustom: "Inline collapsible with truncated HTML table",
    shadcnReplacement: "TraceCollapsible + Shiki CodeBlock + right Sheet SQL table & row inspector",
    whereUsed: "SQL & tool executions inside ChainOfThought",
  },
  {
    element: "DataTable & Base UI",
    group: "Base Component",
    previousCustom: "Plain HTML Table, raw div switches, empty <p> tags, amber Card questionnaire",
    shadcnReplacement: "TanStack Table v9 DataTable, Field+Switch, Empty, Questionnaire, CommandDialog, Toast",
    whereUsed: "Data Explorer, Sidebar, Clarification & Global Notifications",
  },
]

export function AIElementsCatalog() {
  const [search, setSearch] = React.useState("")
  const [filter, setFilter] = React.useState<"all" | "AI Element" | "Base Component">("all")

  const rows = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return REPLACEMENT_MAP.filter((r) => {
      if (filter !== "all" && r.group !== filter) return false
      if (!q) return true
      return (
        r.element.toLowerCase().includes(q) ||
        r.previousCustom.toLowerCase().includes(q) ||
        r.shadcnReplacement.toLowerCase().includes(q) ||
        r.whereUsed.toLowerCase().includes(q)
      )
    })
  }, [search, filter])

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
      <Card>
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <LayersIcon className="size-4 text-primary" />
                <CardTitle>
                  shadcn/ui Base + AI Elements Replacement Map
                </CardTitle>
              </div>
              <CardDescription>
                Every custom widget in the previous frontend mapped to official shadcn Base &amp; AI Elements using the default neutral color system.
              </CardDescription>
            </div>
            <Badge variant="secondary" className="gap-1">
              <SparklesIcon className="size-3" />
              <span>{REPLACEMENT_MAP.length} patterns applied</span>
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter elements, old code, or replacement component…"
              className="max-w-sm"
            />
            <Tabs
              value={filter}
              onValueChange={(v) => {
                if (v === "all" || v === "AI Element" || v === "Base Component") {
                  setFilter(v)
                }
              }}
            >
              <TabsList>
                <TabsTrigger value="all">All ({REPLACEMENT_MAP.length})</TabsTrigger>
                <TabsTrigger value="AI Element">AI Elements (20)</TabsTrigger>
                <TabsTrigger value="Base Component">Base &amp; Data</TabsTrigger>
              </TabsList>
              <TabsContent value={filter} className="hidden" />
            </Tabs>
          </div>

          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">Element</TableHead>
                  <TableHead className="w-28">Kind</TableHead>
                  <TableHead>Replaced in Existing UI</TableHead>
                  <TableHead>New shadcn Composition</TableHead>
                  <TableHead>Location in App</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.element}>
                    <TableCell className="font-medium">{row.element}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.group === "AI Element" ? "secondary" : "outline"
                        }
                      >
                        {row.group}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-normal text-xs text-muted-foreground">
                      {row.previousCustom}
                    </TableCell>
                    <TableCell className="whitespace-normal font-mono text-xs">
                      {row.shadcnReplacement}
                    </TableCell>
                    <TableCell className="whitespace-normal text-xs text-muted-foreground">
                      {row.whereUsed}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
