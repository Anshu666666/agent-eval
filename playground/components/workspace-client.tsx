"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SkipBackIcon,
  SkipForwardIcon,
} from "lucide-react"
import { motion } from "motion/react"
import { useTheme } from "next-themes"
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { Separator } from "@/components/ui/separator"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { ContextMeter } from "@/components/ai-elements/context-meter"
import { MessageTurn } from "@/components/ai-elements/message-turn"
import { PromptInput } from "@/components/ai-elements/prompt-input"
import { SuggestionBar } from "@/components/ai-elements/suggestion-bar"
import { AppSidebar, type WorkspaceTab } from "@/components/app-sidebar"
import { CommandPalette } from "@/components/command-palette"
import { DataExplorer } from "@/components/data-explorer"
import { EvalsPanel } from "@/components/evals-panel"
import { ThemeToggle } from "@/components/theme-toggle"
import { TracesPanel } from "@/components/traces-panel"
import {
  checkBackendHealth,
  clearAllHistory,
  fetchModels,
  fetchTables,
  fetchThreadDetail,
  fetchThreads,
  fetchTraceEvents,
  fetchTraces,
  restoreThreadCheckpoint,
  streamChatRun,
  streamRunEvents,
} from "@/lib/backend"
import {
  FALLBACK_MODELS,
  SANDBOX_TABLES,
  SUGGESTED_PROMPTS,
} from "@/lib/showcase-data"
import {
  createTurnId,
  getMonotonicNow,
} from "@/lib/sandbox-runner"
import type {
  AblationFlags,
  BackendMode,
  ChatTurn,
  EffortLevel,
  FreeModel,
  RunEvent,
  TableMeta,
  ThreadSummary,
  TraceSummary,
} from "@/lib/types"
import {
  BotIcon,
  CableIcon,
  CommandIcon,
  DatabaseIcon,
  FlaskConicalIcon,
  HistoryIcon,
  MessagesSquareIcon,
} from "lucide-react"

const MotionMessageScrollerItem = motion.create(MessageScrollerItem)

function extractErrorMessage(ev: RunEvent): string {
  const payload = ev.payload ?? {}
  if (typeof payload.error === "string") return payload.error
  if (typeof payload.message === "string") return payload.message
  return "Unknown execution error"
}

function buildTurnFromEvents(
  id: string,
  runId: string,
  threadId: string,
  events: RunEvent[],
  checkpointLabel?: string
): ChatTurn {
  const started = events.find((e) => e.event_type === "run_started")
  const finished = [...events]
    .reverse()
    .find((e) => e.event_type === "run_finished")
  const interruptedEv = events.find(
    (e) => e.event_type === "clarification_requested"
  )
  const answerChunks = events.filter((e) => e.event_type === "answer_chunk")
  const lastChunk = answerChunks[answerChunks.length - 1]?.payload?.text

  const finalAnswer = String(
    finished?.payload?.answer ??
      finished?.payload?.answer_preview ??
      finished?.payload?.final_answer ??
      lastChunk ??
      ""
  )

  const status: ChatTurn["status"] = events.some((e) => e.event_type === "error")
    ? "error"
    : finished?.payload?.interrupted
      ? "interrupted"
      : "done"

  return {
    id,
    run_id: runId,
    thread_id: threadId || (started?.payload?.thread_id ? String(started.payload.thread_id) : undefined),
    question: String(started?.payload?.question ?? `Run ${runId}`),
    model: started?.payload?.model ? String(started.payload.model) : undefined,
    flags: started?.payload?.flags as AblationFlags | undefined,
    status,
    events,
    answer: finalAnswer,
    elapsed_ms:
      typeof finished?.payload?.elapsed_ms === "number"
        ? finished.payload.elapsed_ms
        : undefined,
    interrupt_question: interruptedEv?.payload?.question
      ? String(interruptedEv.payload.question)
      : undefined,
    interrupt_options: Array.isArray(interruptedEv?.payload?.options)
      ? interruptedEv.payload.options.map(String)
      : undefined,
    checkpoint_label: checkpointLabel,
  }
}

function applyRunEventToTurn(
  turn: ChatTurn,
  ev: RunEvent,
  startMs: number
): ChatTurn {
  if (
    ev.run_id &&
    typeof ev.seq === "number" &&
    turn.events.some((e) => e.run_id === ev.run_id && e.seq === ev.seq)
  ) {
    return turn
  }

  const nextEvents = [...turn.events, ev]
  let nextQuestion = turn.question
  let nextModel = turn.model
  let nextFlags = turn.flags
  let nextAnswer = turn.answer
  let nextStatus = turn.status
  let nextElapsed = turn.elapsed_ms
  let nextCheckpointLabel = turn.checkpoint_label
  let interruptQ = turn.interrupt_question
  let interruptOpts = turn.interrupt_options
  const nextRunId = ev.run_id || turn.run_id
  const threadId = ev.payload?.thread_id
    ? String(ev.payload.thread_id)
    : turn.thread_id

  if (ev.event_type === "run_started") {
    if (typeof ev.payload?.question === "string" && ev.payload.question) {
      nextQuestion = ev.payload.question
    }
    if (typeof ev.payload?.model === "string" && ev.payload.model) {
      nextModel = ev.payload.model
    }
    if (ev.payload?.flags && typeof ev.payload.flags === "object") {
      nextFlags = ev.payload.flags as AblationFlags
    }
  } else if (ev.event_type === "answer_chunk") {
    if (typeof ev.payload?.text === "string") {
      nextAnswer = ev.payload.text
    } else if (typeof ev.payload?.delta === "string") {
      nextAnswer += ev.payload.delta
    }
  } else if (ev.event_type === "clarification_requested") {
    nextStatus = "interrupted"
    interruptQ = String(
      ev.payload?.question ?? "Please clarify your request:"
    )
    interruptOpts = Array.isArray(ev.payload?.options)
      ? ev.payload.options.map(String)
      : undefined
  } else if (ev.event_type === "run_finished") {
    nextStatus = ev.payload?.interrupted
      ? "interrupted"
      : nextStatus === "error"
        ? "error"
        : "done"
    nextCheckpointLabel = ev.payload?.interrupted
      ? "Clarification checkpoint saved"
      : "Saved turn checkpoint"
    const finalFromPayload =
      ev.payload?.answer ??
      ev.payload?.answer_preview ??
      ev.payload?.final_answer
    if (typeof finalFromPayload === "string" && finalFromPayload) {
      nextAnswer = finalFromPayload
    }
    nextElapsed =
      typeof ev.payload?.elapsed_ms === "number"
        ? ev.payload.elapsed_ms
        : Math.round(getMonotonicNow() - startMs)
  } else if (ev.event_type === "error") {
    nextStatus = "error"
    if (!nextAnswer) {
      nextAnswer = `Error: ${extractErrorMessage(ev)}`
    }
  }

  return {
    ...turn,
    run_id: nextRunId,
    thread_id: threadId,
    question: nextQuestion,
    model: nextModel,
    flags: nextFlags,
    events: nextEvents,
    answer: nextAnswer,
    status: nextStatus,
    checkpoint_label: nextCheckpointLabel,
    interrupt_question: interruptQ,
    interrupt_options: interruptOpts,
    elapsed_ms: nextElapsed ?? Math.round(getMonotonicNow() - startMs),
  }
}

function reconstructTurnsFromRuns(
  threadId: string,
  runs: { run_id: string; events: RunEvent[] }[]
): ChatTurn[] {
  const rawTurns = runs.map((run, idx) =>
    buildTurnFromEvents(
      `thread_${threadId}_${run.run_id}_${idx}`,
      run.run_id,
      threadId,
      run.events,
      `Turn #${idx + 1} saved checkpoint`
    )
  )
  return rawTurns.map((t, idx) => {
    if (idx >= rawTurns.length - 1 || t.status !== "interrupted") return t
    const nextTurn = rawTurns[idx + 1]
    const nextAns = nextTurn.events.find(
      (e) => e.event_type === "clarification_answered"
    )
    const alreadyRecorded = t.events.some(
      (e) => e.event_type === "clarification_answered"
    )
    if (alreadyRecorded) {
      return { ...t, status: "done" }
    }
    const fallbackAnswer = nextTurn.question.startsWith("Clarification: ")
      ? nextTurn.question.slice("Clarification: ".length)
      : nextTurn.question
    const recordedEvent: RunEvent = nextAns ?? {
      run_id: t.run_id ?? "",
      seq: (t.events[t.events.length - 1]?.seq ?? 0) + 1,
      timestamp: new Date().toISOString(),
      event_type: "clarification_answered",
      actor: "orchestrator",
      ns: [],
      payload: {
        question: t.interrupt_question || t.question,
        answer: fallbackAnswer,
      },
    }
    return {
      ...t,
      status: "done",
      events: [...t.events, recordedEvent],
    }
  })
}

export function WorkspaceClient() {
  const { resolvedTheme, setTheme } = useTheme()

  const mode: BackendMode = "live"
  const [backendHealthy, setBackendHealthy] = React.useState<boolean | null>(
    null
  )

  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()

  const activeTab: WorkspaceTab = React.useMemo(() => {
    const segment = pathname?.split("/")[1]
    if (segment === "data" || segment === "traces" || segment === "evals") {
      return segment
    }
    return "chat"
  }, [pathname])

  const setActiveTab = React.useCallback(
    (tab: WorkspaceTab) => {
      const target = `/${tab}`
      if (pathname !== target) {
        router.push(target)
      }
    },
    [pathname, router]
  )
  const [commandOpen, setCommandOpen] = React.useState(false)

  const [models, setModels] = React.useState<FreeModel[]>(FALLBACK_MODELS)
  const [selectedModelId, setSelectedModelId] = React.useState(
    FALLBACK_MODELS[0].id
  )
  const [effort, setEffort] = React.useState<EffortLevel>("fast")

  const [flags, setFlags] = React.useState<AblationFlags>({
    enable_semantic_layer: true,
    enable_critic: false,
    enable_clarification: true,
    enable_memory: true,
  })

  const [tables, setTables] = React.useState<TableMeta[]>(SANDBOX_TABLES)
  const [selectedTableName, setSelectedTableName] = React.useState("")
  const [threads, setThreads] = React.useState<ThreadSummary[]>([])
  const [traces, setTraces] = React.useState<TraceSummary[]>([])
  const [isLoadingHistory, setIsLoadingHistory] = React.useState(true)
  const replayBottomRef = React.useRef<HTMLDivElement>(null)
  const [replayState, setReplayState] = React.useState<{
    turnId: string
    runId: string
    question: string
    model?: string
    allEvents: RunEvent[]
    cursor: number
    playing: boolean
    speed: 0.5 | 1 | 2 | 4
  } | null>(null)

  React.useEffect(() => {
    if (!replayState) return
    const { turnId, runId, question, model, allEvents, cursor } = replayState
    const slice = allEvents.slice(0, cursor)
    const replayTurn = buildTurnFromEvents(
      turnId,
      runId,
      "",
      slice,
      `Trace replay · ${runId.slice(0, 8)}`
    )
    if (!replayTurn.question && question) replayTurn.question = question
    if (!replayTurn.model && model) replayTurn.model = model
    if (cursor < allEvents.length) {
      replayTurn.status = "running"
    }
    setTurns([replayTurn])
    if (replayState.playing) {
      requestAnimationFrame(() => {
        replayBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
      })
    }
  }, [replayState])

  React.useEffect(() => {
    if (!replayState || !replayState.playing) return
    if (replayState.cursor >= replayState.allEvents.length) {
      setReplayState((prev) => (prev ? { ...prev, playing: false } : null))
      return
    }
    const timer = setInterval(() => {
      setReplayState((prev) => {
        if (!prev || !prev.playing) return prev
        const next = Math.min(prev.cursor + 1, prev.allEvents.length)
        return {
          ...prev,
          cursor: next,
          playing: next < prev.allEvents.length,
        }
      })
    }, Math.round(550 / replayState.speed))
    return () => clearInterval(timer)
  }, [replayState])
  const [isClearingHistory, setIsClearingHistory] = React.useState(false)

  const [turns, setTurns] = React.useState<ChatTurn[]>([])
  const [activeThreadId, setActiveThreadId] = React.useState<string | undefined>()
  const [activeTraceId, setActiveTraceId] = React.useState<string | undefined>()

  const [input, setInput] = React.useState("")
  const [restoreTarget, setRestoreTarget] = React.useState<ChatTurn | null>(null)

  const abortRef = React.useRef<AbortController | null>(null)
  const managedThreadKeyRef = React.useRef<string | null>(null)
  const isBusy = turns.some((t) => t.status === "running")
  const activeModel =
    models.find((m) => m.id === selectedModelId) ?? models[0]

  const fetchLiveMetadata = React.useCallback(async () => {
    const health = await checkBackendHealth()
    setBackendHealthy(health.ok)

    const [liveModels, liveTables, liveThreads, liveTraces] =
      await Promise.all([
        fetchModels().catch(() => FALLBACK_MODELS),
        fetchTables().catch(() => SANDBOX_TABLES),
        fetchThreads().catch(() => []),
        fetchTraces().catch(() => []),
      ])

    if (liveModels.length > 0) setModels(liveModels)
    if (liveTables.length > 0) setTables(liveTables)
    setThreads(liveThreads)
    setTraces(liveTraces)
  }, [])

  const hydrateLive = React.useCallback(async () => {
    setIsLoadingHistory(true)
    try {
      await fetchLiveMetadata()
    } catch (err) {
      setBackendHealthy(false)
      toast.add({
        title: "Backend unreachable at http://localhost:8000",
        description:
          err instanceof Error
            ? err.message
            : "Start uvicorn api.main:app --port 8000 to connect.",
        type: "warning",
      })
    } finally {
      setIsLoadingHistory(false)
    }
  }, [fetchLiveMetadata])

  React.useEffect(() => {
    let cancelled = false

    const init = async () => {
      try {
        await fetchLiveMetadata()
      } catch (err) {
        if (cancelled) return
        setBackendHealthy(false)
        toast.add({
          title: "Backend unreachable at http://localhost:8000",
          description:
            err instanceof Error
              ? err.message
              : "Start uvicorn api.main:app --port 8000 to connect.",
          type: "warning",
        })
      } finally {
        if (!cancelled) setIsLoadingHistory(false)
      }
    }

    void init()
    return () => {
      cancelled = true
    }
  }, [fetchLiveMetadata])

  const handleToggleFlag = (key: keyof AblationFlags) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleNewChat = () => {
    abortRef.current?.abort()
    managedThreadKeyRef.current = null
    setReplayState(null)
    setTurns([])
    setActiveThreadId(undefined)
    setActiveTraceId(undefined)
    setInput("")
    if (pathname === "/chat" && searchParams.toString()) {
      router.replace("/chat")
    } else {
      setActiveTab("chat")
    }
    toast.add({
      title: "Started new workspace thread",
      type: "info",
    })
  }

  const handleClearHistory = async () => {
    setIsClearingHistory(true)
    try {
      const res = await clearAllHistory()
      setThreads([])
      setTraces([])
      setTurns([])
      setActiveThreadId(undefined)
      setActiveTraceId(undefined)
      toast.add({
        title: "Cleared stored conversations and traces",
        description: `Removed ${res.cleared_threads} thread(s) and ${res.cleared_traces} trace(s).`,
        type: "success",
      })
    } catch (err) {
      toast.add({
        title: "Failed to clear history",
        description: err instanceof Error ? err.message : "Backend error",
        type: "error",
      })
    } finally {
      setIsClearingHistory(false)
    }
  }

  const handleEffortChange = (nextEffort: EffortLevel) => {
    setEffort(nextEffort)
    if (nextEffort === "fast") {
      setFlags({
        enable_critic: false,
        enable_semantic_layer: true,
        enable_clarification: true,
        enable_memory: true,
      })
    } else if (nextEffort === "balanced") {
      setFlags({
        enable_critic: false,
        enable_semantic_layer: true,
        enable_clarification: true,
        enable_memory: true,
      })
    } else {
      setFlags({
        enable_critic: true,
        enable_semantic_layer: true,
        enable_clarification: true,
        enable_memory: true,
      })
    }
  }

  const submitQuery = async (
    questionText: string,
    options?: {
      resumeTurnId?: string
      resumeValue?: string
      threadIdOverride?: string
      interruptQuestion?: string
    }
  ) => {
    const trimmed = questionText.trim()
    if (!trimmed && !options?.resumeValue) return
    if (isBusy) return

    setActiveTab("chat")

    // Live FastAPI mode: HITL resume & SSE streaming
    const targetThreadId = options?.threadIdOverride ?? activeThreadId
    const targetTurnId = createTurnId()

    const newTurn: ChatTurn = {
      id: targetTurnId,
      question: options?.resumeValue
        ? `Clarification: ${options.resumeValue}`
        : trimmed,
      model: selectedModelId,
      flags: { ...flags },
      status: "running",
      events: [],
      answer: "",
      thread_id: targetThreadId,
    }

    setTurns((prev) => {
      const updatedPrev =
        options?.resumeValue && options.resumeTurnId
          ? prev.map((t) => {
              if (t.id !== options.resumeTurnId) return t
              const alreadyRecorded = t.events.some(
                (e) => e.event_type === "clarification_answered"
              )
              const recordedEvent: RunEvent = {
                run_id: t.run_id ?? "",
                seq: (t.events[t.events.length - 1]?.seq ?? 0) + 1,
                timestamp: new Date().toISOString(),
                event_type: "clarification_answered",
                actor: "orchestrator",
                ns: [],
                payload: {
                  question:
                    options.interruptQuestion ||
                    t.interrupt_question ||
                    t.question,
                  answer: options.resumeValue,
                },
              }
              return {
                ...t,
                status: "done" as const,
                events: alreadyRecorded ? t.events : [...t.events, recordedEvent],
              }
            })
          : prev
      return [...updatedPrev, newTurn]
    })

    if (!options?.resumeValue) {
      setInput("")
    }

    const controller = new AbortController()
    abortRef.current = controller
    const start = getMonotonicNow()

    try {
      await streamChatRun({
        question: trimmed,
        modelName: selectedModelId,
        threadId: targetThreadId,
        resumeValue: options?.resumeValue,
        flags,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.event_type === "run_started" && ev.payload?.thread_id) {
            const tid = String(ev.payload.thread_id)
            const rid = ev.run_id ? String(ev.run_id) : ""
            managedThreadKeyRef.current = `${tid}|${rid}`
            setActiveThreadId(tid)
            if (typeof window !== "undefined") {
              const nextUrl = rid
                ? `/chat?threadId=${encodeURIComponent(tid)}&runId=${encodeURIComponent(rid)}`
                : `/chat?threadId=${encodeURIComponent(tid)}`
              window.history.replaceState(null, "", nextUrl)
            }
          }

          setTurns((prev) =>
            prev.map((turn) =>
              turn.id === targetTurnId
                ? applyRunEventToTurn(turn, ev, start)
                : turn
            )
          )
        },
      })

      setTurns((prev) =>
        prev.map((t) =>
          t.id === targetTurnId && t.status === "running"
            ? { ...t, status: "done" }
            : t
        )
      )

      const [nextThreads, nextTraces] = await Promise.all([
        fetchThreads().catch(() => threads),
        fetchTraces().catch(() => traces),
      ])
      setThreads(nextThreads)
      setTraces(nextTraces)
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        setTurns((prev) =>
          prev.map((t) =>
            t.id === targetTurnId
              ? { ...t, status: "done", answer: t.answer || "_Run stopped by user._" }
              : t
          )
        )
      } else {
        const msg = err instanceof Error ? err.message : "Streaming error"
        setTurns((prev) =>
          prev.map((t) =>
            t.id === targetTurnId
              ? { ...t, status: "error", answer: t.answer || msg }
              : t
          )
        )
        toast.add({
          title: "Backend stream error",
          description: msg,
          type: "error",
        })
      }
    } finally {
      abortRef.current = null
    }
  }

  const followLiveRun = React.useCallback(
    async (
      threadId: string,
      runId: string,
      options?: { priorTurns?: ChatTurn[]; signal?: AbortSignal }
    ) => {
      let controller: AbortController | null = null
      let signal = options?.signal
      if (!signal) {
        abortRef.current?.abort()
        controller = new AbortController()
        abortRef.current = controller
        signal = controller.signal
      }

      setReplayState(null)
      setActiveThreadId(threadId)
      setActiveTraceId(undefined)

      let priorTurns = options?.priorTurns
      if (!priorTurns) {
        try {
          const detail = await fetchThreadDetail(threadId, signal)
          const completedRuns = detail.runs.filter((r) => r.run_id !== runId)
          priorTurns = reconstructTurnsFromRuns(threadId, completedRuns)
        } catch (err) {
          if ((err as Error)?.name === "AbortError") return
          priorTurns = []
        }
      }
      if (signal.aborted) return

      const targetTurnId = `live_${threadId}_${runId}`
      const initialTurn: ChatTurn = {
        id: targetTurnId,
        run_id: runId,
        thread_id: threadId,
        question: `Run ${runId}`,
        status: "running",
        events: [],
        answer: "",
      }
      setTurns([...priorTurns, initialTurn])

      const start = getMonotonicNow()
      try {
        await streamRunEvents({
          runId,
          signal,
          onEvent: (ev) => {
            setTurns((prev) =>
              prev.map((turn) =>
                turn.id === targetTurnId
                  ? applyRunEventToTurn(turn, ev, start)
                  : turn
              )
            )
          },
        })
        if (signal.aborted) return
        setTurns((prev) =>
          prev.map((t) =>
            t.id === targetTurnId && t.status === "running"
              ? { ...t, status: "done" }
              : t
          )
        )
        const [nextThreads, nextTraces] = await Promise.all([
          fetchThreads().catch(() => []),
          fetchTraces().catch(() => []),
        ])
        if (!signal.aborted) {
          setThreads(nextThreads)
          setTraces(nextTraces)
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || signal.aborted) return
        const msg = err instanceof Error ? err.message : "Network error"
        setTurns((prev) =>
          prev.map((t) =>
            t.id === targetTurnId
              ? { ...t, status: "error", answer: t.answer || msg }
              : t
          )
        )
        toast.add({
          title: "Failed to stream run",
          description: msg,
          type: "error",
        })
      } finally {
        if (controller && abortRef.current === controller) {
          abortRef.current = null
        }
      }
    },
    []
  )

  const loadThreadById = React.useCallback(
    async (threadId: string, signal?: AbortSignal) => {
      setReplayState(null)
      setActiveThreadId(threadId)
      setActiveTraceId(undefined)

      try {
        const detail = await fetchThreadDetail(threadId, signal)
        if (signal?.aborted) return
        const lastRun = detail.runs[detail.runs.length - 1]
        const lastRunTerminal = lastRun?.events.some(
          (e) => e.event_type === "run_finished" || e.event_type === "error"
        )
        const activeRunId = detail.live_run_id || (detail.is_live && lastRun && !lastRunTerminal ? lastRun.run_id : null)
        if (activeRunId) {
          const priorTurns = reconstructTurnsFromRuns(
            threadId,
            detail.runs.filter((r) => r.run_id !== activeRunId)
          )
          await followLiveRun(threadId, activeRunId, {
            priorTurns,
            signal,
          })
          return
        }
        setTurns(reconstructTurnsFromRuns(threadId, detail.runs))
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || signal?.aborted) return
        toast.add({
          title: "Failed to load conversation",
          description: err instanceof Error ? err.message : "Network error",
          type: "error",
        })
      }
    },
    [followLiveRun]
  )

  const handleLoadThread = async (thread: ThreadSummary) => {
    abortRef.current?.abort()
    managedThreadKeyRef.current = `${thread.thread_id}|`
    router.push(`/chat?threadId=${encodeURIComponent(thread.thread_id)}`)
    await loadThreadById(thread.thread_id)
  }

  const urlThreadId = searchParams.get("threadId") || searchParams.get("thread")
  const urlRunId = searchParams.get("runId") || searchParams.get("run")

  React.useEffect(() => {
    if (!urlThreadId) return
    const key = `${urlThreadId}|${urlRunId ?? ""}`
    if (managedThreadKeyRef.current === key) return

    const controller = new AbortController()
    abortRef.current?.abort()
    abortRef.current = controller

    if (urlRunId) {
      void followLiveRun(urlThreadId, urlRunId, { signal: controller.signal })
    } else {
      void loadThreadById(urlThreadId, controller.signal)
    }

    return () => {
      controller.abort()
      if (abortRef.current === controller) {
        abortRef.current = null
      }
    }
  }, [urlThreadId, urlRunId, followLiveRun, loadThreadById])

  const loadTraceById = React.useCallback(
    async (runId: string, question = "", model = activeModel.id) => {
      setActiveTraceId(runId)
      setActiveThreadId(undefined)

      try {
        const events = await fetchTraceEvents(runId)
        setReplayState({
          turnId: `replay_${runId}_${createTurnId()}`,
          runId,
          question,
          model,
          allEvents: events,
          cursor: events.length > 0 ? 1 : 0,
          playing: events.length > 1,
          speed: 1,
        })
      } catch (err) {
        toast.add({
          title: "Failed to replay trace",
          description: err instanceof Error ? err.message : "Network error",
          type: "error",
        })
      }
    },
    [activeModel, toast]
  )

  const handleLoadTrace = async (trace: TraceSummary) => {
    router.push(`/chat?traceId=${encodeURIComponent(trace.run_id)}`)
    await loadTraceById(trace.run_id, trace.question ?? "", trace.model)
  }

  React.useEffect(() => {
    const urlTraceId = searchParams.get("traceId")
    if (urlTraceId && urlTraceId !== activeTraceId) {
      void loadTraceById(urlTraceId)
    }
  }, [searchParams, activeTraceId, loadTraceById])

  const handleApprovalDecision = (
    turnId: string,
    decision: "approved" | "denied" | "approval-requested"
  ) => {
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turnId || !t.approval) return t
        const nextAnswer =
          decision === "approved"
            ? "### Fan-Out Safe `geolocation` Summary\n\nPre-aggregated coordinates by `geolocation_zip_code_prefix` (`19,015` unique zip prefixes) cleanly within read-only scan guardrails [2]."
            : decision === "denied"
              ? "_Tool execution denied by reviewer. Kept state-level granularity from `customers` without scanning `geolocation`._"
              : ""
        return {
          ...t,
          approval: { ...t.approval, status: decision },
          answer: nextAnswer,
        }
      })
    )
    if (decision !== "approval-requested") {
      toast.add({
        title:
          decision === "approved"
            ? "Tool execution approved"
            : "Tool execution denied",
        type: decision === "approved" ? "success" : "warning",
      })
    }
  }

  const handleConfirmRestoreCheckpoint = async () => {
    if (!restoreTarget) return
    const target = restoreTarget
    const idx = turns.findIndex((t) => t.id === target.id)
    if (idx < 0) {
      setRestoreTarget(null)
      return
    }

    if (mode === "live" && target.thread_id && target.run_id) {
      try {
        const res = await restoreThreadCheckpoint(target.thread_id, target.run_id)
        setTurns((prev) => prev.slice(0, idx + 1))
        setActiveThreadId(target.thread_id)
        const [nextThreads, nextTraces] = await Promise.all([
          fetchThreads().catch(() => threads),
          fetchTraces().catch(() => traces),
        ])
        setThreads(nextThreads)
        setTraces(nextTraces)
        toast.add({
          title: "Restored backend checkpoint",
          description: res.checkpoint_truncated
            ? `Truncated ${res.deleted_checkpoints} LangGraph checkpoint(s) back to ${target.checkpoint_label ?? "selected turn"}.`
            : `Rewound conversation back to ${target.checkpoint_label ?? "selected turn"}.`,
          type: "success",
        })
      } catch (err) {
        toast.add({
          title: "Checkpoint restore failed",
          description: err instanceof Error ? err.message : "Backend error",
          type: "error",
        })
      } finally {
        setRestoreTarget(null)
      }
      return
    }

    setTurns((prev) => prev.slice(0, idx + 1))
    toast.add({
      title: "Restored conversation checkpoint",
      description: `Rewound conversation back to ${target.checkpoint_label ?? "selected turn"}.`,
      type: "success",
    })
    setRestoreTarget(null)
  }

  const handleInspectSource = (target: string) => {
    const tableMatch = tables.find(
      (t) => target === t.name || target.includes(t.name)
    )
    if (tableMatch) {
      setSelectedTableName(tableMatch.name)
      setActiveTab("data")
      return
    }
    toast.add({
      title: "Verified Semantic Reference",
      description: target,
      type: "info",
    })
  }

  return (
    <SidebarProvider defaultOpen>
      <AppSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewChat={handleNewChat}
        onRefreshHistory={async () => {
          if (mode !== "live") return
          try {
            const [nextThreads, nextTraces] = await Promise.all([
              fetchThreads(),
              fetchTraces(),
            ])
            setThreads(nextThreads)
            setTraces(nextTraces)
          } catch (err) {
            toast.add({
              title: "Refresh failed",
              description: err instanceof Error ? err.message : "Network error",
              type: "error",
            })
          }
        }}
        flags={flags}
        onToggleFlag={handleToggleFlag}
        threads={threads}
        traces={traces}
        activeThreadId={activeThreadId}
        activeTraceId={activeTraceId}
        onLoadThread={handleLoadThread}
        onLoadTrace={handleLoadTrace}
        isLoadingHistory={isLoadingHistory}
        isStreaming={isBusy}
      />

      <SidebarInset className="flex h-dvh min-w-0 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="relative z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background px-3 md:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />

            <Tabs
              value={activeTab}
              onValueChange={(v) => {
                if (
                  v === "chat" ||
                  v === "data" ||
                  v === "traces" ||
                  v === "evals"
                ) {
                  setActiveTab(v)
                }
              }}
            >
              <TabsList>
                <TabsTrigger value="chat">
                  <MessagesSquareIcon
                    data-icon="inline-start"
                    className="text-amber-500 dark:text-amber-400"
                  />
                  <span className="hidden sm:inline">Chat</span>
                </TabsTrigger>
                <TabsTrigger value="data">
                  <DatabaseIcon
                    data-icon="inline-start"
                    className="text-sky-600 dark:text-sky-400"
                  />
                  <span className="hidden sm:inline">Data</span>
                </TabsTrigger>
                <TabsTrigger value="traces">
                  <HistoryIcon
                    data-icon="inline-start"
                    className="text-emerald-600 dark:text-emerald-400"
                  />
                  <span className="hidden sm:inline">Traces</span>
                </TabsTrigger>
                <TabsTrigger value="evals">
                  <FlaskConicalIcon
                    data-icon="inline-start"
                    className="text-teal-600 dark:text-teal-400"
                  />
                  <span className="hidden sm:inline">Evals</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge
              variant="outline"
              className={
                backendHealthy === false
                  ? "h-7 gap-1.5 border-destructive/40 bg-destructive/10 px-2.5 text-xs text-destructive"
                  : "h-7 gap-1.5 border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs text-emerald-700 dark:text-emerald-300"
              }
            >
              <CableIcon className="size-3.5" />
              <span className="hidden md:inline">
                {backendHealthy === false ? "Backend Offline" : "FastAPI :8000"}
              </span>
            </Badge>

            <ContextMeter
              turns={turns}
              selectedModel={activeModel}
              draftText={input}
            />

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setCommandOpen(true)}
              aria-label="Open command palette"
              className="hidden sm:inline-flex"
            >
              <CommandIcon />
            </Button>

            <ThemeToggle />
          </div>
        </header>

        {/* Main Workspace Body */}
        {activeTab === "chat" && (
          <>
            {replayState && (
              <div className="relative z-20 shrink-0 border-b border-blue-500/30 bg-background">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-400">
                      <span
                        className={`size-1.5 rounded-full bg-blue-400 ${
                          replayState.playing ? "animate-ping" : ""
                        }`}
                      />
                      REPLAY MODE
                    </span>
                    <span className="font-mono text-foreground/90 tabular-nums">
                      Step {replayState.cursor} / {replayState.allEvents.length}
                    </span>
                    {replayState.allEvents[replayState.cursor - 1] && (
                      <span className="hidden rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                        {replayState.allEvents[replayState.cursor - 1].event_type}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      title="Previous step"
                      disabled={replayState.cursor <= 1}
                      onClick={() =>
                        setReplayState((prev) =>
                          prev
                            ? { ...prev, playing: false, cursor: Math.max(1, prev.cursor - 1) }
                            : null
                        )
                      }
                    >
                      <SkipBackIcon className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      size="icon-xs"
                      title={
                        replayState.playing
                          ? "Pause"
                          : replayState.cursor >= replayState.allEvents.length
                            ? "Restart"
                            : "Play"
                      }
                      onClick={() =>
                        setReplayState((prev) => {
                          if (!prev) return null
                          if (prev.cursor >= prev.allEvents.length) {
                            return { ...prev, cursor: 1, playing: true }
                          }
                          return { ...prev, playing: !prev.playing }
                        })
                      }
                    >
                      {replayState.playing ? (
                        <PauseIcon className="size-3.5" />
                      ) : replayState.cursor >= replayState.allEvents.length ? (
                        <RotateCcwIcon className="size-3.5" />
                      ) : (
                        <PlayIcon className="size-3.5" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-xs"
                      title="Next step"
                      disabled={replayState.cursor >= replayState.allEvents.length}
                      onClick={() =>
                        setReplayState((prev) =>
                          prev
                            ? {
                                ...prev,
                                playing: false,
                                cursor: Math.min(prev.allEvents.length, prev.cursor + 1),
                              }
                            : null
                        )
                      }
                    >
                      <SkipForwardIcon className="size-3.5" />
                    </Button>
                    <select
                      aria-label="Replay speed"
                      value={replayState.speed}
                      onChange={(e) => {
                        const val = Number(e.target.value) as 0.5 | 1 | 2 | 4
                        setReplayState((prev) => (prev ? { ...prev, speed: val } : null))
                      }}
                      className="h-6 rounded-md border border-border bg-background px-1.5 font-mono text-[11px] text-foreground outline-none focus:border-blue-500"
                    >
                      <option value={0.5}>0.5x</option>
                      <option value={1}>1x</option>
                      <option value={2}>2x</option>
                      <option value={4}>4x</option>
                    </select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        setReplayState((prev) =>
                          prev
                            ? { ...prev, playing: false, cursor: prev.allEvents.length }
                            : null
                        )
                      }
                    >
                      Skip to End
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setReplayState(null)}
                    >
                      Exit Replay
                    </Button>
                  </div>
                </div>
                <div className="h-0.5 w-full bg-white/10">
                  <div
                    className="h-full bg-white transition-all duration-300 ease-out"
                    style={{
                      width: `${Math.round(
                        (replayState.cursor / Math.max(1, replayState.allEvents.length)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          <div className="flex min-h-0 flex-1 flex-col">
            <MessageScrollerProvider autoScroll={!replayState}>
              <MessageScroller
                className={
                  replayState?.playing
                    ? "min-h-0 flex-1 overflow-hidden"
                    : "min-h-0 flex-1"
                }
              >
                <MessageScrollerViewport className="px-4 py-6">
                  <MessageScrollerContent className="mx-auto w-full max-w-4xl">
                    {turns.length === 0 ? (
                      <div className="my-auto flex flex-col items-center justify-center py-12">
                        <Empty className="max-w-lg border bg-card">
                          <EmptyHeader>
                            <EmptyMedia
                              variant="icon"
                              className="bg-blue-500/12 text-blue-600 dark:text-blue-400"
                            >
                              <BotIcon />
                            </EmptyMedia>
                            <EmptyTitle>
                              Olist Deep Analytics Playground
                            </EmptyTitle>
                            <EmptyDescription>
                              Ask multi-table DuckDB questions powered by shadcn
                              AI Elements: Chain of Thought, Plan &amp; Queue,
                              Subagents, Critic audits, Sheet SQL inspector, and
                              Inline Citations.
                            </EmptyDescription>
                          </EmptyHeader>
                        </Empty>
                      </div>
                    ) : (
                      turns.map((turn, idx) => (
                        <MotionMessageScrollerItem
                          key={turn.id}
                          messageId={turn.id}
                          scrollAnchor={idx === turns.length - 1}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18 }}
                        >
                          <MessageTurn
                            turn={turn}
                            mode={mode}
                            isBusy={isBusy || Boolean(replayState)}
                            tables={tables}
                            onAnswerClarification={(turnId, answer) =>
                              submitQuery(turn.question, {
                                resumeTurnId: turnId,
                                resumeValue: answer,
                                threadIdOverride: turn.thread_id,
                                interruptQuestion: turn.interrupt_question,
                              })
                            }
                            onApprovalDecision={handleApprovalDecision}
                            onRestoreCheckpoint={setRestoreTarget}
                            onRetryTurn={(q) => submitQuery(q)}
                            onEditPrompt={(q) => setInput(q)}
                            onFeedback={(turnId, value) => {
                              setTurns((prev) =>
                                prev.map((t) =>
                                  t.id === turnId
                                    ? {
                                        ...t,
                                        feedback:
                                          t.feedback === value ? null : value,
                                      }
                                    : t
                                )
                              )
                            }}
                            onInspectSource={handleInspectSource}
                          />
                        </MotionMessageScrollerItem>
                      ))
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>

                <div ref={replayBottomRef} />
                <MessageScrollerButton direction="end" />
              </MessageScroller>
            </MessageScrollerProvider>

            {/* Composer Footer */}
            <div className="relative z-20 shrink-0 border-t bg-background px-4 py-3">
              <div className="mx-auto flex w-full max-w-4xl flex-col gap-2">
                <SuggestionBar
                  suggestions={SUGGESTED_PROMPTS}
                  disabled={isBusy || Boolean(replayState)}
                  onSelect={(prompt) => {
                    setInput(prompt)
                  }}
                />
                <PromptInput
                  value={input}
                  onChange={setInput}
                  onSubmit={() => {
                    if (!replayState) submitQuery(input)
                  }}
                  onStop={() => abortRef.current?.abort()}
                  isStreaming={isBusy}
                  disabled={Boolean(replayState)}
                  placeholder={
                    replayState
                      ? "Chat replay is running — exit replay to send a message..."
                      : undefined
                  }
                  models={models}
                  selectedModelId={selectedModelId}
                  onModelChange={setSelectedModelId}
                  effort={effort}
                  onEffortChange={handleEffortChange}
                />
              </div>
            </div>
          </div>
          </>
        )}

        {activeTab === "data" && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <DataExplorer
              tables={tables}
              selectedTableName={selectedTableName}
              onSelectTable={setSelectedTableName}
              onAskAboutTable={(tableName) => {
                setInput(`Inspect sample grain and top metrics in ${tableName}`)
                setActiveTab("chat")
              }}
              mode={mode}
            />
          </div>
        )}

        {activeTab === "traces" && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <TracesPanel
              traces={traces}
              threads={threads}
              activeTraceId={activeTraceId}
              activeThreadId={activeThreadId}
              isLoading={isLoadingHistory}
              isClearing={isClearingHistory}
              onRefresh={() => {
                void hydrateLive()
              }}
              onLoadTrace={(trace) => {
                void handleLoadTrace(trace)
              }}
              onLoadThread={(thread) => {
                void handleLoadThread(thread)
              }}
              onClearAll={handleClearHistory}
            />
          </div>
        )}

        {activeTab === "evals" && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <EvalsPanel mode={mode} />
          </div>
        )}
      </SidebarInset>

      {/* Command Palette */}
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onSelectTab={setActiveTab}
        onSelectPrompt={(p) => setInput(p)}
        onSelectTable={setSelectedTableName}
        onLoadThread={handleLoadThread}
        onToggleTheme={() =>
          setTheme(resolvedTheme === "dark" ? "light" : "dark")
        }
        tables={tables}
        threads={threads}
      />

      {/* Checkpoint Restore AlertDialog */}
      <AlertDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => {
          if (!open) setRestoreTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore conversation checkpoint?</AlertDialogTitle>
            <AlertDialogDescription>
              Subsequent turns after{" "}
              {restoreTarget?.checkpoint_label ?? "this checkpoint"} will be
              removed (and persisted LangGraph checkpoints truncated in Live
              mode) so you can branch from this point.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmRestoreCheckpoint}>
              Restore checkpoint
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarProvider>
  )
}
