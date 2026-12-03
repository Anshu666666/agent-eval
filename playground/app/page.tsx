"use client";

import { useEffect, useRef, useState } from "react";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireItem,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { PlanPanel } from "@/components/ai-elements/plan-panel";
import { TraceTimeline } from "@/components/ai-elements/subagent-step";
import { SuggestionBar } from "@/components/ai-elements/suggestion-bar";
import { DataExplorer } from "@/components/ai-elements/data-explorer";
import { ReplaySidebar } from "@/components/ai-elements/replay-sidebar";
import { EvalsPanel } from "@/components/ai-elements/evals-panel";
import { MarkdownAnswer } from "@/components/ai-elements/markdown-answer";
import {
  FALLBACK_MODELS,
  ModelSelector,
  type EffortLevel,
} from "@/components/ai-elements/model-selector";
import { ContextMeter } from "@/components/ai-elements/context-meter";
import { ArtifactTerminalPanel } from "@/components/ai-elements/terminal-log";
import { SourcesAndCitations } from "@/components/ai-elements/sources-citations";
import { PlotlyChartCard } from "@/components/ai-elements/plotly-chart";
import type { AblationFlags, ChatTurn, FreeModel, RunEvent } from "@/lib/types";
import {
  BookmarkCheckIcon,
  BotIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CopyIcon,
  DatabaseIcon,
  FlaskConicalIcon,
  GripHorizontalIcon,
  GripVerticalIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusIcon,
  SendIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SquareIcon,
  SunIcon,
  UserIcon,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function buildTurnFromEvents(
  id: string,
  runId: string,
  threadId: string,
  events: RunEvent[]
): ChatTurn {
  const started = events.find((e) => e.event_type === "run_started");
  const finished = events.find((e) => e.event_type === "run_finished");
  const interruptedEv = events.find((e) => e.event_type === "clarification_requested");
  const answerChunks = events.filter((e) => e.event_type === "answer_chunk");
  const finalAnswer =
    finished?.payload?.answer ||
    finished?.payload?.answer_preview ||
    answerChunks[answerChunks.length - 1]?.payload?.text ||
    "";

  const status: ChatTurn["status"] = events.some((e) => e.event_type === "error")
    ? "error"
    : finished?.payload?.interrupted
    ? "interrupted"
    : "done";

  return {
    id,
    run_id: runId,
    thread_id: threadId,
    question: started?.payload?.question || `Run ${runId}`,
    model: started?.payload?.model,
    flags: started?.payload?.flags,
    status,
    events,
    answer: finalAnswer,
    elapsed_ms: finished?.payload?.elapsed_ms,
    interrupt_question: interruptedEv?.payload?.question,
    interrupt_options: interruptedEv?.payload?.options,
  };
}

export default function PlaygroundPage() {
  const [models, setModels] = useState<FreeModel[]>(FALLBACK_MODELS);
  const [modelName, setModelName] = useState(FALLBACK_MODELS[0].id);
  const [effort, setEffort] = useState<EffortLevel>("balanced");

  useEffect(() => {
    fetch(`${API_BASE}/api/models`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.models && Array.isArray(data.models) && data.models.length > 0) {
          setModels(data.models);
        }
      })
      .catch(() => {});
  }, []);

  const selectedModel = models.find((m) => m.id === modelName);
  const [isDark, setIsDark] = useState(true);
  const [flags, setFlags] = useState<AblationFlags>({
    enable_critic: false,
    enable_semantic_layer: true,
    enable_clarification: true,
    enable_memory: true,
  });
  const [ablationOpen, setAblationOpen] = useState(true);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customClarifications, setCustomClarifications] = useState<Record<string, string>>({});

  // Resizable sidebar & chat window state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(310);
  const [ablationHeight, setAblationHeight] = useState(88);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeTurnIdRef = useRef<string | null>(null);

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

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (moveEvent: MouseEvent) => {
      const next = Math.max(220, Math.min(540, startW + (moveEvent.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const stopRun = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const activeId = activeTurnIdRef.current;
    if (activeId) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === activeId && t.status === "running"
            ? {
                ...t,
                status: "done",
                answer: t.answer || "_Run stopped by user._",
              }
            : t
        )
      );
    }
    setIsStreaming(false);
  };

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
  };

  const handleEffortChange = (nextEffort: EffortLevel) => {
    setEffort(nextEffort);
    if (nextEffort === "fast") {
      setFlags({
        enable_critic: false,
        enable_semantic_layer: false,
        enable_clarification: true,
        enable_memory: true,
      });
    } else if (nextEffort === "balanced") {
      setFlags({
        enable_critic: false,
        enable_semantic_layer: true,
        enable_clarification: true,
        enable_memory: true,
      });
    } else {
      setFlags({
        enable_critic: true,
        enable_semantic_layer: true,
        enable_clarification: true,
        enable_memory: true,
      });
    }
  };

  const runQuestion = async (
    questionText: string,
    resumeValue?: string,
    threadIdOverride?: string,
    clarificationMeta?: { turnId: string; interruptQuestion?: string }
  ) => {
    const q = questionText.trim();
    if (!q || isStreaming) return;

    const targetThreadId = threadIdOverride ?? activeThreadId;
    const turnId = `turn_${Date.now()}`;
    const newTurn: ChatTurn = {
      id: turnId,
      question: resumeValue ? `Clarification: ${resumeValue}` : q,
      model: modelName,
      flags: { ...flags },
      status: "running",
      events: [],
      answer: "",
      thread_id: targetThreadId,
    };

    setTurns((prev) => {
      const updatedPrev =
        resumeValue && clarificationMeta?.turnId
          ? prev.map((t) => {
              if (t.id !== clarificationMeta.turnId) return t;
              const alreadyRecorded = t.events.some(
                (e) => e.event_type === "clarification_answered"
              );
              const recordedEvent: RunEvent = {
                run_id: t.run_id || "",
                seq: (t.events[t.events.length - 1]?.seq ?? 0) + 1,
                timestamp: new Date().toISOString(),
                event_type: "clarification_answered",
                actor: "orchestrator",
                ns: [],
                payload: {
                  question:
                    clarificationMeta.interruptQuestion ||
                    t.interrupt_question ||
                    t.question,
                  answer: resumeValue,
                },
              };
              return {
                ...t,
                status: "done" as const,
                events: alreadyRecorded ? t.events : [...t.events, recordedEvent],
              };
            })
          : prev;
      return [...updatedPrev, newTurn];
    });
    setInput("");
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    activeTurnIdRef.current = turnId;

    try {
      const res = await fetch(`${API_BASE}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          question: q,
          model_name: modelName,
          thread_id: targetThreadId ?? null,
          resume_value: resumeValue ?? null,
          flags,
        }),
      });

      if (!res.body) throw new Error("No stream body returned from API.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const chunk of lines) {
          const dataLine = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!dataLine) continue;
          const ev: RunEvent = JSON.parse(dataLine.slice(6));

          if (ev.event_type === "run_started" && ev.payload?.thread_id) {
            setActiveThreadId(ev.payload.thread_id);
          }

          setTurns((prev) =>
            prev.map((t) => {
              if (t.id !== turnId) return t;
              const updatedEvents = [...t.events, ev];
              let nextStatus = t.status;
              let nextAnswer = t.answer;
              let nextElapsed = t.elapsed_ms;
              let nextIntQuestion = t.interrupt_question;
              let nextIntOptions = t.interrupt_options;
              const nextRunId = ev.run_id || t.run_id;
              const nextThreadId = ev.payload?.thread_id || t.thread_id;

              if (ev.event_type === "answer_chunk") {
                nextAnswer = ev.payload?.text || nextAnswer;
              } else if (ev.event_type === "clarification_requested") {
                nextStatus = "interrupted";
                nextIntQuestion = ev.payload?.question || nextIntQuestion;
                nextIntOptions = ev.payload?.options || nextIntOptions;
              } else if (ev.event_type === "run_finished") {
                nextStatus = ev.payload?.interrupted ? "interrupted" : "done";
                nextAnswer = ev.payload?.answer || nextAnswer;
                nextElapsed = ev.payload?.elapsed_ms;
              } else if (ev.event_type === "error") {
                nextStatus = "error";
                nextAnswer = `Error: ${ev.payload?.error || "Execution error"}`;
              }

              return {
                ...t,
                run_id: nextRunId,
                thread_id: nextThreadId,
                status: nextStatus,
                events: updatedEvents,
                answer: nextAnswer,
                elapsed_ms: nextElapsed,
                interrupt_question: nextIntQuestion,
                interrupt_options: nextIntOptions,
              };
            })
          );
        }
      }
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return;
      }
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                status: "error",
                answer: `Connection error: ${err?.message || "Is FastAPI running on port 8000?"}`,
              }
            : t
        )
      );
    } finally {
      abortRef.current = null;
      activeTurnIdRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleReplay = async (runId: string) => {
    const res = await fetch(`${API_BASE}/api/traces/${runId}`);
    if (!res.ok) {
      throw new Error(`Failed to fetch trace ${runId} (${res.status})`);
    }
    const data = await res.json();
    const events: RunEvent[] = data.events;
    const started = events.find((e) => e.event_type === "run_started");
    const tid = started?.payload?.thread_id || "";
    const replayTurn = buildTurnFromEvents(
      `replay_${runId}_${Date.now()}`,
      runId,
      tid,
      events
    );
    setTurns((prev) => [...prev, replayTurn]);
  };

  const handleResumeThread = async (threadId: string) => {
    const res = await fetch(`${API_BASE}/api/threads/${threadId}`);
    if (!res.ok) {
      throw new Error(`Failed to load thread ${threadId} (${res.status})`);
    }
    const data = await res.json();
    const rawTurns: ChatTurn[] = data.runs.map((r: any, idx: number) =>
      buildTurnFromEvents(
        `thread_${threadId}_${r.run_id}_${idx}`,
        r.run_id,
        threadId,
        r.events
      )
    );
    const loadedTurns: ChatTurn[] = rawTurns.map((t, idx) => {
      if (idx >= rawTurns.length - 1 || t.status !== "interrupted") return t;
      const nextTurn = rawTurns[idx + 1];
      const nextAns = nextTurn.events.find(
        (e) => e.event_type === "clarification_answered"
      );
      const alreadyRecorded = t.events.some(
        (e) => e.event_type === "clarification_answered"
      );
      if (alreadyRecorded) {
        return { ...t, status: "done" };
      }
      const fallbackAnswer = nextTurn.question.startsWith("Clarification: ")
        ? nextTurn.question.slice("Clarification: ".length)
        : nextTurn.question;
      const recordedEvent: RunEvent = nextAns || {
        run_id: t.run_id || "",
        seq: (t.events[t.events.length - 1]?.seq ?? 0) + 1,
        timestamp: new Date().toISOString(),
        event_type: "clarification_answered",
        actor: "orchestrator",
        ns: [],
        payload: {
          question: t.interrupt_question || t.question,
          answer: fallbackAnswer,
        },
      };
      return {
        ...t,
        status: "done",
        events: [...t.events, recordedEvent],
      };
    });
    setTurns(loadedTurns);
    setActiveThreadId(threadId);
  };

  const startNewThread = () => {
    setTurns([]);
    setActiveThreadId(undefined);
  };

  const restoreCheckpoint = (turnIndex: number) => {
    setTurns((prev) => prev.slice(0, turnIndex + 1));
  };

  const copyAnswer = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    });
  };

  const toggleFlag = (key: keyof AblationFlags) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex flex-col h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-card/80 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <BotIcon className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight">
                Olist Analytics Agent
              </h1>
              <Badge variant="secondary" className="text-[10px] font-mono">
                agent-v1
              </Badge>
              {activeThreadId && (
                <Badge variant="outline" className="text-[10px] font-mono">
                  {activeThreadId}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              DeepAgents • Persistent SQLite Memory • Parallel Subagents & Tools
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ModelSelector
            models={models}
            modelName={modelName}
            onModelChange={setModelName}
            effort={effort}
            onEffortChange={handleEffortChange}
            disabled={isStreaming}
          />
          <ContextMeter
            turns={turns}
            contextLength={selectedModel?.context_length}
            modelLabel={selectedModel?.label || modelName}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleTheme}
            title="Toggle Dark / Light Theme"
          >
            {isDark ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
          </Button>
        </div>
      </header>

      {/* Main Tabs */}
      <Tabs defaultValue="chat" className="flex-1 flex flex-col min-h-0 p-4 gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="xs"
              className="h-8 gap-1 text-xs"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
            >
              {sidebarOpen ? (
                <PanelLeftCloseIcon className="size-3.5" />
              ) : (
                <PanelLeftOpenIcon className="size-3.5" />
              )}
            </Button>
            <TabsList className="w-fit">
              <TabsTrigger value="chat" className="gap-1.5 text-xs">
                <SparklesIcon className="size-3.5" />
                Chat & Live Trace
              </TabsTrigger>
              <TabsTrigger value="data" className="gap-1.5 text-xs">
                <DatabaseIcon className="size-3.5" />
                Data Explorer (9 Tables)
              </TabsTrigger>
              <TabsTrigger value="evals" className="gap-1.5 text-xs">
                <FlaskConicalIcon className="size-3.5" />
                Evals & Test Results
              </TabsTrigger>
            </TabsList>
          </div>

          <Button
            variant="outline"
            size="xs"
            className="h-8 text-xs gap-1"
            onClick={startNewThread}
            disabled={isStreaming}
          >
            <PlusIcon className="size-3.5" />
            New Conversation
          </Button>
        </div>

        {/* CHAT TAB (Resizable Split Pane) */}
        <TabsContent
          value="chat"
          ref={containerRef}
          className="flex-1 min-h-0 flex flex-col lg:flex-row gap-0 mt-0 overflow-hidden"
        >
          {/* Left Resizable Sidebar */}
          {sidebarOpen && (
            <>
              <div
                style={{ width: `${sidebarWidth}px` }}
                className="shrink-0 hidden lg:flex flex-col gap-3 overflow-auto pr-2"
              >
                <Collapsible open={ablationOpen} onOpenChange={setAblationOpen}>
                  <Card className="overflow-hidden">
                    <CardHeader className="py-2.5 px-3">
                      <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-medium hover:text-primary transition-colors cursor-pointer w-full text-left">
                        <ChevronDownIcon
                          className={`size-3.5 transition-transform ${
                            ablationOpen ? "" : "-rotate-90"
                          }`}
                        />
                        <SlidersHorizontalIcon className="size-3.5 text-primary" />
                        <span>Ablation Toggles</span>
                      </CollapsibleTrigger>
                    </CardHeader>
                    <CollapsibleContent>
                      <CardContent className="px-3 pb-2 pt-0">
                        <div
                          style={{ height: `${ablationHeight}px` }}
                          className="overflow-y-auto pr-1 flex flex-col gap-2.5 text-xs"
                        >
                          {(
                            [
                              ["enable_critic", "Critic Subagent"],
                              ["enable_semantic_layer", "Semantic Layer (YAML)"],
                            ] as const
                          ).map(([key, label]) => (
                            <div key={key} className="flex items-center justify-between">
                              <span>{label}</span>
                              <Switch
                                checked={flags[key]}
                                onCheckedChange={() => toggleFlag(key)}
                                disabled={isStreaming}
                              />
                            </div>
                          ))}
                          <p className="text-[11px] text-muted-foreground pt-0.5">
                            Clarification & SQLite memory stay always enabled.
                          </p>
                        </div>
                      </CardContent>
                      <div
                        onMouseDown={(e) =>
                          startHeightResize(e, ablationHeight, setAblationHeight, 80, 360)
                        }
                        title="Drag to resize Ablation Toggles height"
                        className="h-3 w-full cursor-row-resize flex items-center justify-center group border-t border-border/40 hover:bg-muted/40 transition-colors"
                      >
                        <div className="w-12 h-1 rounded-full bg-border group-hover:bg-primary/70 transition-colors flex items-center justify-center">
                          <GripHorizontalIcon className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
                        </div>
                      </div>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>

                <ReplaySidebar
                  onReplay={handleReplay}
                  onResumeThread={handleResumeThread}
                  activeThreadId={activeThreadId}
                />
              </div>

              {/* Draggable Resizer Handle */}
              <div
                onMouseDown={startResize}
                title="Drag to resize chat window"
                className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group"
              >
                <div className="h-12 w-1 rounded-full bg-border group-hover:bg-primary/70 transition-colors flex items-center justify-center">
                  <GripVerticalIcon className="size-3 text-muted-foreground opacity-0 group-hover:opacity-100" />
                </div>
              </div>
            </>
          )}

          {/* Right Resizable Chat + Trace Window */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0 rounded-xl border bg-card/60 overflow-hidden resize-y">
            <div className="flex-1 min-h-0 p-4">
              <MessageScrollerProvider autoScroll>
                <MessageScroller>
                  <MessageScrollerViewport>
                    <MessageScrollerContent>
                      {turns.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-center gap-4">
                          <div className="rounded-full bg-primary/10 border border-primary/20 p-3.5">
                            <BotIcon className="size-6 text-primary" />
                          </div>
                          <div className="max-w-md space-y-1.5">
                            <h2 className="text-base font-semibold tracking-tight">
                              Ask a business question or resume a saved conversation
                            </h2>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                              Conversations and user preferences persist locally in SQLite. Drag the sidebar divider to resize the chat window.
                            </p>
                          </div>
                          <SuggestionBar
                            onSelect={(p) => runQuestion(p)}
                            disabled={isStreaming}
                          />
                        </div>
                      ) : (
                        turns.flatMap((turn, idx) => {
                          const planEvents = turn.events.filter(
                            (e) => e.event_type === "plan_updated"
                          );
                          const latestTodos =
                            planEvents[planEvents.length - 1]?.payload?.todos || [];
                          const customVal = customClarifications[turn.id] || "";
                          const dynamicOptions = turn.interrupt_options || [];

                          return [
                            /* User Turn (scrollAnchor per shadcn Chat spec) */
                            <MessageScrollerItem
                              key={`${turn.id}_user`}
                              messageId={`${turn.id}_user`}
                              scrollAnchor
                            >
                              <Message align="end">
                                <MessageAvatar className="size-7 bg-secondary">
                                  <UserIcon className="size-3.5" />
                                </MessageAvatar>
                                <MessageContent>
                                  <Bubble align="end" variant="secondary">
                                    <BubbleContent>{turn.question}</BubbleContent>
                                  </Bubble>
                                </MessageContent>
                              </Message>
                            </MessageScrollerItem>,

                            /* Agent Turn */
                            <MessageScrollerItem
                              key={`${turn.id}_agent`}
                              messageId={`${turn.id}_agent`}
                            >
                              <MessageGroup className="gap-3">
                                <Message align="start">
                                  <MessageAvatar className="size-7 bg-primary text-primary-foreground">
                                    <BotIcon className="size-3.5" />
                                  </MessageAvatar>
                                  <MessageContent>
                                    <MessageHeader className="gap-2 px-0 flex-wrap">
                                      <Badge
                                        variant={
                                          turn.status === "error"
                                            ? "destructive"
                                            : turn.status === "running"
                                            ? "default"
                                            : "outline"
                                        }
                                        className="text-[10px]"
                                      >
                                        {turn.status}
                                      </Badge>
                                      {turn.model && (
                                        <span className="font-mono text-[11px]">
                                          {turn.model}
                                        </span>
                                      )}
                                      {turn.elapsed_ms && (
                                        <span className="flex items-center gap-1 text-[11px]">
                                          <ClockIcon className="size-3" />
                                          {(turn.elapsed_ms / 1000).toFixed(2)}s
                                        </span>
                                      )}
                                      {turn.run_id && (
                                        <span className="font-mono text-[11px]">
                                          {turn.run_id}
                                        </span>
                                      )}
                                    </MessageHeader>

                                    {latestTodos.length > 0 && (
                                      <PlanPanel todos={latestTodos} />
                                    )}

                                    <TraceTimeline
                                      events={turn.events}
                                      isRunning={turn.status === "running"}
                                    />

                                    {/* Dynamic Clarification Questionnaire + Custom Subjective Input */}
                                    {turn.status === "interrupted" && (
                                      <Card className="border-amber-500/40 bg-amber-500/5">
                                        <CardContent className="p-4">
                                          <Questionnaire
                                            onSubmit={(e) => {
                                              e.preventDefault();
                                              const fd = new FormData(e.currentTarget);
                                              const picked = String(
                                                fd.get("clarification") || ""
                                              );
                                              const finalClarification =
                                                customVal.trim() ||
                                                (picked && picked !== "__custom__"
                                                  ? picked
                                                  : dynamicOptions[0]);
                                              if (!finalClarification) {
                                                throw new Error(
                                                  "Select an option or enter a custom clarification."
                                                );
                                              }
                                              runQuestion(
                                                turn.question,
                                                finalClarification,
                                                turn.thread_id,
                                                {
                                                  turnId: turn.id,
                                                  interruptQuestion:
                                                    turn.interrupt_question,
                                                }
                                              );
                                            }}
                                          >
                                            <QuestionnaireItem name="clarification">
                                              <QuestionnaireTitle className="text-sm">
                                                Clarification Needed
                                              </QuestionnaireTitle>
                                              <QuestionnaireDescription className="text-foreground/90">
                                                {turn.interrupt_question ||
                                                  "Please clarify how you want me to proceed:"}
                                              </QuestionnaireDescription>
                                              <QuestionnaireChoices>
                                                {dynamicOptions.map((opt) => (
                                                  <QuestionnaireChoice key={opt} value={opt}>
                                                    {opt}
                                                  </QuestionnaireChoice>
                                                ))}
                                                <QuestionnaireChoice value="__custom__">
                                                  Custom subjective response
                                                  <QuestionnaireChoiceDescription>
                                                    Type your own metric, timeframe, or instructions below
                                                  </QuestionnaireChoiceDescription>
                                                </QuestionnaireChoice>
                                              </QuestionnaireChoices>
                                            </QuestionnaireItem>

                                            <div className="space-y-1.5 pt-1">
                                              <label className="text-[11px] font-medium text-muted-foreground">
                                                Custom clarification (optional — overrides choice if filled):
                                              </label>
                                              <Textarea
                                                value={customVal}
                                                onChange={(e) =>
                                                  setCustomClarifications((prev) => ({
                                                    ...prev,
                                                    [turn.id]: e.target.value,
                                                  }))
                                                }
                                                placeholder="e.g., Focus on revenue by customer_state for Q2 vs Q3 2018..."
                                                className="min-h-[60px] text-xs"
                                              />
                                            </div>

                                            <QuestionnaireActions>
                                              <QuestionnaireSubmit size="sm" disabled={isStreaming}>
                                                Resume Agent
                                              </QuestionnaireSubmit>
                                            </QuestionnaireActions>
                                          </Questionnaire>
                                        </CardContent>
                                      </Card>
                                    )}

                                    {/* Inline Interactive Plotly HTML Charts */}
                                    {turn.events
                                      .filter((e) => e.event_type === "plot_generated")
                                      .map((p) => (
                                        <PlotlyChartCard
                                          key={p.seq}
                                          title={String(p.payload?.title || "Interactive Chart")}
                                          html={p.payload?.html}
                                          plotFile={p.payload?.plot_file}
                                          callerTag={p.payload?.subagent_instance || p.actor}
                                        />
                                      ))}

                                    {/* Rendered Markdown Final Answer (flat, borderless) */}
                                    {turn.answer && (
                                      <Bubble variant="ghost" className="max-w-full w-full">
                                        <BubbleContent className="w-full py-1 px-0">
                                          <MarkdownAnswer content={turn.answer} />
                                          <SourcesAndCitations events={turn.events} />
                                        </BubbleContent>
                                      </Bubble>
                                    )}

                                    {/* File Tree & Formatted Run Log Viewer */}
                                    {turn.status !== "running" && (
                                      <ArtifactTerminalPanel
                                        runId={turn.run_id}
                                        events={turn.events}
                                      />
                                    )}

                                    {/* Message Actions */}
                                    {turn.status !== "running" && (
                                      <MessageFooter className="px-0 gap-2 pt-1">
                                        {turn.answer && (
                                          <Button
                                            variant="ghost"
                                            size="xs"
                                            className="h-6 text-[11px] gap-1"
                                            onClick={() =>
                                              copyAnswer(turn.id, turn.answer)
                                            }
                                          >
                                            {copiedId === turn.id ? (
                                              <CheckIcon className="size-3 text-emerald-400" />
                                            ) : (
                                              <CopyIcon className="size-3" />
                                            )}
                                            {copiedId === turn.id ? "Copied" : "Copy"}
                                          </Button>
                                        )}
                                      </MessageFooter>
                                    )}

                                    {/* AI Elements Checkpoint Divider */}
                                    {turn.status !== "running" && idx < turns.length - 1 && (
                                      <div className="flex items-center gap-2 pt-2">
                                        <Separator className="flex-1" />
                                        <Button
                                          variant="outline"
                                          size="xs"
                                          className="h-6 text-[10px] gap-1.5 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
                                          onClick={() => restoreCheckpoint(idx)}
                                        >
                                          <BookmarkCheckIcon className="size-3 text-primary" />
                                          <span>Checkpoint • Turn {idx + 1} • Restore</span>
                                        </Button>
                                        <Separator className="flex-1" />
                                      </div>
                                    )}
                                  </MessageContent>
                                </Message>
                              </MessageGroup>
                            </MessageScrollerItem>,
                          ];
                        })
                      )}
                    </MessageScrollerContent>
                  </MessageScrollerViewport>
                  <MessageScrollerButton />
                </MessageScroller>
              </MessageScrollerProvider>
            </div>

            {/* Prompt Input Footer using shadcn InputGroup */}
            <div className="border-t p-3 bg-muted/20 flex flex-col gap-2">
              {turns.length > 0 && (
                <SuggestionBar
                  onSelect={(p) => runQuestion(p)}
                  disabled={isStreaming}
                />
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runQuestion(input);
                }}
              >
                <InputGroup>
                  <InputGroupTextarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        runQuestion(input);
                      }
                    }}
                    placeholder="Ask about Olist orders, revenue, delivery delays, categories..."
                    className="min-h-[48px] max-h-36 text-sm"
                    disabled={isStreaming}
                  />
                  <InputGroupAddon align="block-end" className="justify-between">
                    <InputGroupText className="text-[11px]">
                      Enter to send • Shift+Enter for newline
                    </InputGroupText>
                    {isStreaming ? (
                      <InputGroupButton
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={stopRun}
                        className="gap-1.5"
                      >
                        <SquareIcon className="size-3 fill-current" />
                        Stop
                      </InputGroupButton>
                    ) : (
                      <InputGroupButton
                        type="submit"
                        variant="default"
                        size="sm"
                        disabled={!input.trim()}
                        className="gap-1.5"
                      >
                        <SendIcon className="size-3.5" />
                        Send
                      </InputGroupButton>
                    )}
                  </InputGroupAddon>
                </InputGroup>
              </form>
            </div>
          </div>
        </TabsContent>

        {/* DATA EXPLORER TAB */}
        <TabsContent value="data" className="flex-1 min-h-0 mt-0">
          <DataExplorer />
        </TabsContent>

        {/* EVALS TAB */}
        <TabsContent value="evals" className="flex-1 min-h-0 mt-0 overflow-auto">
          <EvalsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
