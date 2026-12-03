"use client";

import { useState } from "react";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  FileIcon,
  FolderIcon,
  FolderOpenIcon,
  ListFilterIcon,
  TerminalIcon,
} from "lucide-react";
import type { RunEvent } from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const EVENT_COLORS: Record<string, string> = {
  run_started: "border-sky-500/40 text-sky-300",
  subagent_started: "border-indigo-500/40 text-indigo-300",
  subagent_finished: "border-indigo-500/40 text-indigo-200",
  tool_call_started: "border-amber-500/40 text-amber-300",
  tool_call_finished: "border-amber-500/40 text-amber-200",
  sql_executed: "border-emerald-500/40 text-emerald-300",
  critic_verdict: "border-teal-500/40 text-teal-300",
  clarification_requested: "border-yellow-500/40 text-yellow-300",
  clarification_answered: "border-emerald-500/40 text-emerald-300",
  error: "border-destructive/50 text-destructive",
  run_finished: "border-primary/40 text-primary",
};

export function ArtifactTerminalPanel({
  runId,
  events,
}: {
  runId?: string;
  events: RunEvent[];
}) {
  const [logText, setLogText] = useState<string | null>(null);
  const [jsonlText, setJsonlText] = useState<string | null>(null);
  const [selectedTableFile, setSelectedTableFile] = useState<string | null>(null);
  const [tableJsonText, setTableJsonText] = useState<string | null>(null);
  const [parsedEvents, setParsedEvents] = useState<RunEvent[] | null>(null);
  const [viewMode, setViewMode] = useState<"formatted" | "raw" | "jsonl" | "table">("formatted");
  const [filterType, setFilterType] = useState<string>("all");
  const [loading, setLoading] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [tracesDirOpen, setTracesDirOpen] = useState(true);
  const [tablesDirOpen, setTablesDirOpen] = useState(true);
  const [logsDirOpen, setLogsDirOpen] = useState(true);
  const [copied, setCopied] = useState(false);

  if (!runId) return null;

  const tableFiles = events
    .filter((e) => e.event_type === "sql_executed" && e.payload?.table_file)
    .map((e) => e.payload.table_file as string);

  const fetchLog = async (nextMode?: "formatted" | "raw" | "jsonl") => {
    setLoading(true);
    setLogError(null);
    if (nextMode) setViewMode(nextMode);
    try {
      const res = await fetch(`${API_BASE}/api/logs/${runId}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching /api/logs/${runId}`);
      }
      const data = await res.json();
      setLogText(data.log);
      setJsonlText(data.jsonl || "");
      setParsedEvents(data.events);
    } catch (err: any) {
      setLogError(String(err?.message || err));
    } finally {
      setLoading(false);
    }
  };

  const openTableArtifact = async (fileName: string) => {
    setLoading(true);
    setLogError(null);
    setSelectedTableFile(fileName);
    setViewMode("table");
    setTerminalOpen(true);
    try {
      const res = await fetch(`${API_BASE}/api/tables/artifact/${encodeURIComponent(fileName)}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching table artifact ${fileName}`);
      }
      const data = await res.json();
      setTableJsonText(JSON.stringify(data, null, 2));
    } catch (err: any) {
      setLogError(String(err?.message || err));
    } finally {
      setLoading(false);
    }
  };

  const openLogFile = (mode: "raw" | "jsonl") => {
    setTerminalOpen(true);
    if (!logText) {
      fetchLog(mode);
    } else {
      setViewMode(mode);
    }
  };

  const displayEvents = (parsedEvents || events).filter((ev) => {
    if (filterType === "all") return true;
    if (filterType === "subagents")
      return ev.event_type.startsWith("subagent_") || ev.event_type === "critic_verdict";
    if (filterType === "tools") return ev.event_type.startsWith("tool_call_");
    if (filterType === "sql") return ev.event_type === "sql_executed";
    if (filterType === "errors") return ev.event_type === "error";
    return true;
  });

  const activeTextForCopy =
    viewMode === "raw"
      ? logText || ""
      : viewMode === "jsonl"
      ? jsonlText || ""
      : viewMode === "table"
      ? tableJsonText || ""
      : JSON.stringify(displayEvents, null, 2);

  const activePath =
    viewMode === "table" && selectedTableFile
      ? `traces/tables/${selectedTableFile}`
      : viewMode === "jsonl"
      ? `traces/${runId}.jsonl`
      : `logs/${runId}.log`;

  return (
    <Trace className="py-0.5">
      {/* AI Elements File Tree Pattern */}
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <FolderIcon className="text-amber-400" />
            </TraceIcon>
            <TraceTitle className="font-medium text-foreground">
              File Tree • Run Artifacts ({2 + tableFiles.length} files)
            </TraceTitle>
            <TraceDescription className="font-mono text-[11px]">
              click any file to inspect
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="space-y-1 font-mono text-xs py-1">
            {/* traces/ */}
            <Collapsible open={tracesDirOpen} onOpenChange={setTracesDirOpen}>
              <CollapsibleTrigger className="flex items-center gap-1.5 text-foreground/90 hover:text-primary cursor-pointer py-0.5">
                <ChevronRightIcon
                  className={`size-3 transition-transform ${tracesDirOpen ? "rotate-90" : ""}`}
                />
                {tracesDirOpen ? (
                  <FolderOpenIcon className="size-3.5 text-amber-400" />
                ) : (
                  <FolderIcon className="size-3.5 text-amber-400" />
                )}
                <span>traces/</span>
              </CollapsibleTrigger>
              <CollapsibleContent className="pl-5 space-y-1">
                <button
                  type="button"
                  onClick={() => openLogFile("jsonl")}
                  className="flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-muted/40 rounded px-1.5 py-0.5 w-full text-left"
                >
                  <FileIcon className="size-3.5 text-emerald-400 shrink-0" />
                  <span>{runId}.jsonl</span>
                </button>
                {tableFiles.length > 0 && (
                  <Collapsible open={tablesDirOpen} onOpenChange={setTablesDirOpen}>
                    <CollapsibleTrigger className="flex items-center gap-1.5 text-foreground/85 hover:text-primary cursor-pointer py-0.5">
                      <ChevronRightIcon
                        className={`size-3 transition-transform ${tablesDirOpen ? "rotate-90" : ""}`}
                      />
                      {tablesDirOpen ? (
                        <FolderOpenIcon className="size-3.5 text-sky-400" />
                      ) : (
                        <FolderIcon className="size-3.5 text-sky-400" />
                      )}
                      <span>tables/ ({tableFiles.length})</span>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="pl-5 space-y-0.5">
                      {tableFiles.map((tf) => (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => openTableArtifact(tf)}
                          className="flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-muted/40 rounded px-1.5 py-0.5 w-full text-left"
                        >
                          <FileIcon className="size-3.5 text-sky-400 shrink-0" />
                          <span>{tf}</span>
                        </button>
                      ))}
                    </CollapsibleContent>
                  </Collapsible>
                )}
              </CollapsibleContent>
            </Collapsible>

            {/* logs/ */}
            <Collapsible open={logsDirOpen} onOpenChange={setLogsDirOpen}>
              <CollapsibleTrigger className="flex items-center gap-1.5 text-foreground/90 hover:text-primary cursor-pointer py-0.5">
                <ChevronRightIcon
                  className={`size-3 transition-transform ${logsDirOpen ? "rotate-90" : ""}`}
                />
                {logsDirOpen ? (
                  <FolderOpenIcon className="size-3.5 text-amber-400" />
                ) : (
                  <FolderIcon className="size-3.5 text-amber-400" />
                )}
                <span>logs/</span>
              </CollapsibleTrigger>
              <CollapsibleContent className="pl-5 space-y-1">
                <button
                  type="button"
                  onClick={() => openLogFile("raw")}
                  className="flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-muted/40 rounded px-1.5 py-0.5 w-full text-left"
                >
                  <FileIcon className="size-3.5 text-purple-400 shrink-0" />
                  <span>{runId}.log</span>
                </button>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>

      {/* AI Elements Terminal Pattern */}
      <TraceCollapsible
        open={terminalOpen}
        onOpenChange={(open) => {
          setTerminalOpen(open);
          if (open && !logText) fetchLog();
        }}
      >
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <TerminalIcon className="text-primary" />
            </TraceIcon>
            <TraceTitle className="font-medium text-foreground">
              Terminal • Run Log ({runId}.log)
            </TraceTitle>
            <TraceDescription>
              {events.length} events • click to inspect
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="space-y-2 py-1">
            <div className="rounded-lg border bg-zinc-950 overflow-hidden">
              {/* Terminal Chrome Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-zinc-900/80 px-3 py-2">
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="size-2 rounded-full bg-rose-500/70" />
                    <span className="size-2 rounded-full bg-amber-400/70" />
                    <span className="size-2 rounded-full bg-emerald-400/80" />
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {activePath}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant={viewMode === "formatted" ? "secondary" : "ghost"}
                    size="xs"
                    className="h-6 text-[10px]"
                    onClick={() => setViewMode("formatted")}
                  >
                    Formatted
                  </Button>
                  <Button
                    variant={viewMode === "raw" ? "secondary" : "ghost"}
                    size="xs"
                    className="h-6 text-[10px]"
                    onClick={() => openLogFile("raw")}
                  >
                    Raw Log
                  </Button>
                  <Button
                    variant={viewMode === "jsonl" ? "secondary" : "ghost"}
                    size="xs"
                    className="h-6 text-[10px]"
                    onClick={() => openLogFile("jsonl")}
                  >
                    JSONL
                  </Button>
                  {selectedTableFile && (
                    <Button
                      variant={viewMode === "table" ? "secondary" : "ghost"}
                      size="xs"
                      className="h-6 text-[10px]"
                      onClick={() => setViewMode("table")}
                    >
                      Table JSON
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => {
                      navigator.clipboard.writeText(activeTextForCopy).then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      });
                    }}
                    title="Copy terminal output"
                  >
                    {copied ? (
                      <CheckIcon className="size-3 text-emerald-400" />
                    ) : (
                      <CopyIcon className="size-3" />
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    className="h-6 text-[10px]"
                    onClick={() => fetchLog()}
                    disabled={loading}
                  >
                    {loading ? "Loading..." : "Refresh"}
                  </Button>
                </div>
              </div>

              {viewMode === "formatted" && (
                <div className="flex flex-wrap items-center gap-1 px-3 py-1.5 border-b border-white/10 bg-zinc-900/40">
                  {(["all", "subagents", "tools", "sql", "errors"] as const).map((f) => (
                    <Button
                      key={f}
                      variant={filterType === f ? "secondary" : "ghost"}
                      size="xs"
                      className="h-5 text-[10px] capitalize gap-1"
                      onClick={() => setFilterType(f)}
                    >
                      {f === "all" && <ListFilterIcon className="size-2.5" />}
                      {f}
                    </Button>
                  ))}
                </div>
              )}

              {logError && (
                <div className="m-2 rounded-md border border-destructive/50 bg-destructive/10 p-2 text-xs text-destructive font-mono">
                  {logError}
                </div>
              )}

              {viewMode === "raw" ? (
                <pre className="p-3 font-mono text-[11px] text-emerald-300 max-h-80 overflow-auto whitespace-pre-wrap">
                  {logText || "Loading raw log..."}
                </pre>
              ) : viewMode === "jsonl" ? (
                <pre className="p-3 font-mono text-[11px] text-sky-300 max-h-80 overflow-auto whitespace-pre-wrap">
                  {jsonlText || "Loading JSONL trace..."}
                </pre>
              ) : viewMode === "table" ? (
                <pre className="p-3 font-mono text-[11px] text-amber-200 max-h-80 overflow-auto whitespace-pre-wrap">
                  {tableJsonText || "Select a table artifact from File Tree..."}
                </pre>
              ) : (
                <div className="p-2.5 space-y-2 max-h-80 overflow-auto divide-y divide-white/5">
                  {displayEvents.map((ev) => (
                    <div
                      key={ev.seq}
                      className="pt-2 first:pt-0 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[10px] text-muted-foreground">
                            #{String(ev.seq).padStart(3, "0")}
                          </span>
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-mono ${
                              EVENT_COLORS[ev.event_type] || ""
                            }`}
                          >
                            {ev.event_type}
                          </Badge>
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            {ev.payload?.subagent_instance || ev.actor}
                          </Badge>
                        </div>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <pre className="font-mono text-[11px] text-foreground/90 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                        {JSON.stringify(
                          ev.event_type === "plot_generated" && ev.payload?.html
                            ? { ...ev.payload, html: `[HTML ${String(ev.payload.html).length} chars]` }
                            : ev.payload,
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
