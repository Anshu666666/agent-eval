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
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { PlanPanel } from "@/components/ai-elements/plan-panel";
import { TraceTimeline } from "@/components/ai-elements/subagent-step";
import { SuggestionBar } from "@/components/ai-elements/suggestion-bar";
import { DataExplorer } from "@/components/ai-elements/data-explorer";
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
  ClockIcon,
  CopyIcon,
  MoonIcon,
  SendIcon,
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
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [activeTab, setActiveTab] = useState("chat");
  const [activeThreadId, setActiveThreadId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customClarifications, setCustomClarifications] = useState<Record<string, string>>({});

  const abortRef = useRef<AbortController | null>(null);
  const activeTurnIdRef = useRef<string | null>(null);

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
    <SidebarProvider
      style={{ "--sidebar-width": "17.5rem" } as React.CSSProperties}
      className="h-dvh overflow-hidden"
    >
      <AppSidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onNewThread={startNewThread}
        onReplay={handleReplay}
        onResumeThread={handleResumeThread}
        activeThreadId={activeThreadId}
        flags={flags}
        onToggleFlag={toggleFlag}
        isStreaming={isStreaming}
      />

      <SidebarInset className="h-dvh min-h-0 flex flex-col overflow-hidden bg-background text-foreground">
        {/* Responsive Header */}
        <header className="border-b px-3 sm:px-4 py-2 flex flex-col md:flex-row md:items-center md:justify-between gap-2 bg-card/60 backdrop-blur shrink-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <SidebarTrigger className="-ml-1 shrink-0" />
              <Separator orientation="vertical" className="h-4 shrink-0" />
              <h1 className="text-sm font-semibold tracking-tight truncate">
                Olist Analytics Agent
              </h1>
              <Badge variant="secondary" className="hidden sm:inline-flex text-[10px] font-mono shrink-0">
                agent-v1
              </Badge>
              {activeThreadId && (
                <Badge variant="outline" className="hidden lg:inline-flex text-[10px] font-mono shrink-0">
                  {activeThreadId}
                </Badge>
              )}
            </div>

            <div className="flex md:hidden items-center gap-1.5 shrink-0">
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
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <ModelSelector
              models={models}
              modelName={modelName}
              onModelChange={setModelName}
              effort={effort}
              onEffortChange={handleEffortChange}
              disabled={isStreaming}
            />
            <div className="hidden md:flex items-center gap-2 shrink-0">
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
          </div>
        </header>

        {/* Main Views */}
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="flex-1 flex flex-col min-h-0 gap-0"
        >
          <TabsContent
            value="chat"
            className="flex-1 min-h-0 flex flex-col mt-0 overflow-hidden"
          >
            {/* Chat + Trace Window (centered comfortable reading width) */}
            <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 min-h-0">
              <MessageScrollerProvider autoScroll>
                <MessageScroller>
                  <MessageScrollerViewport>
                    <MessageScrollerContent className="w-full max-w-3xl lg:max-w-4xl mx-auto px-3 sm:px-6 py-4">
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
                              Conversations, SQL CSV artifacts, and user preferences persist locally. Toggle the sidebar with the top-left button or <kbd className="font-mono text-[10px]">Ctrl+B</kbd>.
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

            {/* Prompt Input Footer using shadcn InputGroup (aligned to centered column) */}
            <div className="border-t border-border/50 bg-background/80 backdrop-blur py-2.5 shrink-0">
              <div className="w-full max-w-3xl lg:max-w-4xl mx-auto px-3 sm:px-6 flex flex-col gap-2">
              {turns.length > 0 && (
                <SuggestionBar
                  onSelect={(p) => runQuestion(p)}
                  disabled={isStreaming}
                  compact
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
                    <InputGroupText className="text-[11px] hidden sm:inline">
                      Enter to send • Shift+Enter for newline
                    </InputGroupText>
                    <InputGroupText className="text-[11px] sm:hidden">
                      Enter to send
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
          </div>
        </TabsContent>

        {/* DATA EXPLORER TAB */}
        <TabsContent value="data" className="flex-1 min-h-0 mt-0 p-2 sm:p-4 overflow-auto">
          <DataExplorer />
        </TabsContent>

        {/* EVALS TAB */}
        <TabsContent value="evals" className="flex-1 min-h-0 mt-0 p-2 sm:p-4 overflow-auto">
          <EvalsPanel />
        </TabsContent>
      </Tabs>
      </SidebarInset>
    </SidebarProvider>
  );
}
