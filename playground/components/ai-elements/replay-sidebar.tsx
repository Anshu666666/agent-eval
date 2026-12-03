"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ChevronDownIcon,
  GripHorizontalIcon,
  HistoryIcon,
  MessageSquareIcon,
  PlayIcon,
  RefreshCwIcon,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface TraceSummary {
  run_id: string;
  question: string;
  model: string;
  timestamp: string;
  flags: Record<string, boolean>;
}

interface ThreadSummary {
  thread_id: string;
  title: string;
  model: string;
  run_ids: string[];
  status: string;
  updated_at: string;
}

export function ReplaySidebar({
  onReplay,
  onResumeThread,
  activeThreadId,
}: {
  onReplay: (runId: string) => void;
  onResumeThread: (threadId: string) => void;
  activeThreadId?: string;
}) {
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [threadsOpen, setThreadsOpen] = useState(true);
  const [tracesOpen, setTracesOpen] = useState(true);
  const [threadsHeight, setThreadsHeight] = useState(176);
  const [tracesHeight, setTracesHeight] = useState(176);

  const startHeightResize = (
    e: React.MouseEvent,
    startH: number,
    setH: (val: number) => void,
    minH: number,
    maxH: number
  ) => {
    e.preventDefault();
    const startY = e.clientY;
    const onMove = (moveEvent: MouseEvent) => {
      const next = Math.max(minH, Math.min(maxH, startH + (moveEvent.clientY - startY)));
      setH(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const loadAll = async () => {
    setErrorMsg(null);
    const [tRes, cRes] = await Promise.all([
      fetch(`${API_BASE}/api/traces`),
      fetch(`${API_BASE}/api/threads`),
    ]);
    if (!tRes.ok) {
      throw new Error(`Failed to fetch /api/traces (${tRes.status})`);
    }
    if (!cRes.ok) {
      throw new Error(`Failed to fetch /api/threads (${cRes.status})`);
    }
    const [tData, cData] = await Promise.all([tRes.json(), cRes.json()]);
    setTraces(tData.traces);
    setThreads(cData.threads);
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(String(err?.message || err)));
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {errorMsg && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-2 text-[11px] text-destructive font-mono">
          {errorMsg}
        </div>
      )}

      {/* Collapsible + Vertically Resizable Saved Conversations */}
      <Collapsible open={threadsOpen} onOpenChange={setThreadsOpen}>
        <Card className="overflow-hidden">
          <CardHeader className="py-2.5 px-3 flex flex-row items-center justify-between space-y-0">
            <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-medium hover:text-primary transition-colors cursor-pointer flex-1 text-left">
              <ChevronDownIcon
                className={`size-3.5 transition-transform ${
                  threadsOpen ? "" : "-rotate-90"
                }`}
              />
              <MessageSquareIcon className="size-3.5 text-primary" />
              <span>Saved Conversations ({threads.length})</span>
            </CollapsibleTrigger>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() =>
                loadAll().catch((err) => setErrorMsg(String(err?.message || err)))
              }
            >
              <RefreshCwIcon className="size-3" />
            </Button>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="px-3 pb-2 pt-0">
              <div
                style={{ height: `${threadsHeight}px` }}
                className="overflow-y-auto pr-1 flex flex-col gap-2"
              >
                {threads.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Conversations persist automatically to SQLite once you send a message.
                  </p>
                ) : (
                  threads.map((th) => {
                    const isActive = activeThreadId === th.thread_id;
                    return (
                      <button
                        key={th.thread_id}
                        onClick={() => onResumeThread(th.thread_id)}
                        className={`flex flex-col gap-1 rounded-md border p-2 text-left transition-colors shrink-0 ${
                          isActive
                            ? "border-primary bg-primary/10"
                            : "hover:bg-muted/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-[10px] text-muted-foreground truncate">
                            {th.thread_id}
                          </span>
                          <Badge
                            variant={th.status === "interrupted" ? "default" : "outline"}
                            className="text-[9px]"
                          >
                            {th.status}
                          </Badge>
                        </div>
                        <p className="text-xs font-medium line-clamp-2">{th.title}</p>
                        <span className="text-[10px] text-muted-foreground">
                          {th.run_ids.length} run{th.run_ids.length === 1 ? "" : "s"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </CardContent>
            <div
              onMouseDown={(e) =>
                startHeightResize(e, threadsHeight, setThreadsHeight, 84, 480)
              }
              title="Drag to resize Saved Conversations height"
              className="h-3 w-full cursor-row-resize flex items-center justify-center group border-t border-border/40 hover:bg-muted/40 transition-colors"
            >
              <div className="w-12 h-1 rounded-full bg-border group-hover:bg-primary/70 transition-colors flex items-center justify-center">
                <GripHorizontalIcon className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
              </div>
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      {/* Collapsible + Vertically Resizable Saved Traces */}
      <Collapsible open={tracesOpen} onOpenChange={setTracesOpen}>
        <Card className="overflow-hidden">
          <CardHeader className="py-2.5 px-3 flex flex-row items-center justify-between space-y-0">
            <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-medium hover:text-primary transition-colors cursor-pointer flex-1 text-left">
              <ChevronDownIcon
                className={`size-3.5 transition-transform ${
                  tracesOpen ? "" : "-rotate-90"
                }`}
              />
              <HistoryIcon className="size-3.5 text-primary" />
              <span>Saved Traces (Replay)</span>
            </CollapsibleTrigger>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() =>
                loadAll().catch((err) => setErrorMsg(String(err?.message || err)))
              }
            >
              <RefreshCwIcon className="size-3" />
            </Button>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="px-3 pb-2 pt-0">
              <div
                style={{ height: `${tracesHeight}px` }}
                className="overflow-y-auto pr-1 flex flex-col gap-2"
              >
                {traces.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    No saved traces yet.
                  </p>
                ) : (
                  traces.map((t) => (
                    <button
                      key={t.run_id}
                      onClick={() => onReplay(t.run_id)}
                      className="flex flex-col gap-1 rounded-md border p-2 text-left hover:bg-muted/60 transition-colors shrink-0"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] text-muted-foreground truncate">
                          {t.run_id}
                        </span>
                        <PlayIcon className="size-3 text-primary shrink-0" />
                      </div>
                      <p className="text-xs font-medium line-clamp-2">
                        {t.question || "Recorded run"}
                      </p>
                      {t.model && (
                        <Badge variant="outline" className="w-fit text-[9px] font-mono">
                          {t.model}
                        </Badge>
                      )}
                    </button>
                  ))
                )}
              </div>
            </CardContent>
            <div
              onMouseDown={(e) =>
                startHeightResize(e, tracesHeight, setTracesHeight, 84, 480)
              }
              title="Drag to resize Saved Traces height"
              className="h-3 w-full cursor-row-resize flex items-center justify-center group border-t border-border/40 hover:bg-muted/40 transition-colors"
            >
              <div className="w-12 h-1 rounded-full bg-border group-hover:bg-primary/70 transition-colors flex items-center justify-center">
                <GripHorizontalIcon className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
              </div>
            </div>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  );
}
