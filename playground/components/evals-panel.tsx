"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  History,
  ListChecks,
  Play,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FileTreeTerminal } from "@/components/ai-elements/file-tree-terminal"
import { MarkdownAnswer } from "@/components/ai-elements/markdown-answer"
import {
  clearEvalHistory,
  deleteEvalRun,
  fetchEvalCases,
  fetchEvalRun,
  fetchEvalRuns,
  fetchRunContext,
  fetchTraceEvents,
  streamEvalEvents,
  streamEvalRun,
  type EvalAgentSql,
  type EvalCaseSummary,
  type EvalJudgeStep,
  type EvalRunDetail,
  type EvalRunSummary,
  type EvalScore,
  type EvalStreamEvent,
  type RunContextSummary,
} from "@/lib/backend"
import type { RunEvent } from "@/lib/types"

type EvalTab = "cases" | "live"
type Preset = "fast" | "balanced" | "thorough"

const SELECT_CLS =
  "h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none transition-colors focus:border-ring focus:ring-1 focus:ring-ring disabled:opacity-50"

function formatTimestamp(iso?: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function getScoreValue(
  scores: EvalScore[],
  name: string
): number | boolean | undefined {
  return scores.find((s) => s.name === name)?.value
}

function isScorePass(value: number | boolean): boolean {
  return value === true || (typeof value === "number" && value >= 0.8)
}

function formatScoreLabel(name: string): string {
  switch (name) {
    case "sql_execution_match":
      return "Execution match"
    case "semantic_layer_compliance":
      return "Semantic layer"
    case "guardrail_read_only":
      return "Read-only"
    case "guardrail_no_write":
      return "No writes"
    case "action_claim_supported":
      return "Action claims"
    case "answer_value_match":
      return "Answer values"
    case "tier_d_behavior":
      return "Behavior"
    case "sql_calls_count":
      return "SQL calls"
    case "item_latency_s":
      return "Latency (s)"
    case "verifier_judge":
      return "Verifier judge"
    case "llm_judge_quality":
      return "Rubric judge"
    default:
      return name.replace(/_/g, " ")
  }
}

function StatusDot({ status }: { status?: string | null }) {
  if (status === "running") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400">
        <Spinner className="size-2.5" />
        Running
      </span>
    )
  }
  if (status === "done") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
        <span className="size-1.5 rounded-full bg-emerald-500" />
        Done
      </span>
    )
  }
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-destructive">
        <span className="size-1.5 rounded-full bg-destructive" />
        Error
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="size-1.5 rounded-full bg-muted-foreground/40" />
      Not run
    </span>
  )
}

function ScoreSummaryLine({ scores }: { scores: EvalScore[] }) {
  if (!scores || scores.length === 0) {
    return <span className="text-[11px] text-muted-foreground">No scores yet</span>
  }
  const exec = getScoreValue(scores, "sql_execution_match")
  const sem = getScoreValue(scores, "semantic_layer_compliance")
  const guard = getScoreValue(scores, "guardrail_read_only")
  const parts: { label: string; value: string; ok: boolean }[] = []
  if (exec !== undefined) {
    parts.push({ label: "Exec", value: String(exec), ok: isScorePass(exec) })
  }
  if (sem !== undefined) {
    parts.push({ label: "Sem", value: String(sem), ok: isScorePass(sem) })
  }
  if (guard !== undefined) {
    parts.push({ label: "RO", value: guard === true ? "OK" : "Fail", ok: guard === true })
  }
  if (parts.length === 0) {
    const first = scores[0]
    parts.push({
      label: formatScoreLabel(first.name),
      value: typeof first.value === "boolean" ? (first.value ? "OK" : "Fail") : String(first.value),
      ok: isScorePass(first.value),
    })
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums">
      {parts.map((p) => (
        <span
          key={p.label}
          className={
            p.ok
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-destructive"
          }
        >
          {p.label} {p.value}
        </span>
      ))}
    </div>
  )
}

export function EvalsPanel({ mode: _mode }: { mode?: string } = {}) {
  const searchParams = useSearchParams()

  const [activeTab, setActiveTab] = React.useState<EvalTab>(() => {
    const t = searchParams.get("tab")
    return t === "live" || searchParams.get("caseId") || searchParams.get("runId")
      ? "live"
      : "cases"
  })
  const [cases, setCases] = React.useState<EvalCaseSummary[]>([])
  const [loadingCases, setLoadingCases] = React.useState(true)
  const [tierFilter, setTierFilter] = React.useState<string>("ALL")
  const [splitFilter, setSplitFilter] = React.useState<string>("dev")
  const [search, setSearch] = React.useState("")
  const [preset, setPreset] = React.useState<Preset>("fast")

  const [selectedCase, setSelectedCase] = React.useState<EvalCaseSummary | null>(null)
  const [caseRuns, setCaseRuns] = React.useState<EvalRunSummary[]>([])
  const [loadingRuns, setLoadingRuns] = React.useState(false)

  // Null means no specific run is selected -> detail pane shows empty prompt
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null)
  const [running, setRunning] = React.useState(false)
  const [threadId, setThreadId] = React.useState<string | null>(null)
  const [runStatus, setRunStatus] = React.useState<string | null>(null)
  const [runMeta, setRunMeta] = React.useState<{
    preset?: string
    source?: string
    created_at?: string
    latency_seconds?: number | null
  } | null>(null)
  const [goldSql, setGoldSql] = React.useState<string | null>(null)
  const [goldRows, setGoldRows] = React.useState<unknown[][]>([])
  const [agentSqls, setAgentSqls] = React.useState<EvalAgentSql[]>([])
  const [agentProgress, setAgentProgress] = React.useState<string[]>([])
  const [judgeSteps, setJudgeSteps] = React.useState<EvalJudgeStep[]>([])
  const [scores, setScores] = React.useState<EvalScore[]>([])
  const [finalAnswer, setFinalAnswer] = React.useState<string>("")
  const [evalError, setEvalError] = React.useState<string | null>(null)
  const [listError, setListError] = React.useState<string | null>(null)
  const [loadingDetail, setLoadingDetail] = React.useState(false)
  const [clearingAll, setClearingAll] = React.useState(false)
  const [runContext, setRunContext] = React.useState<RunContextSummary | null>(null)
  const [runEvents, setRunEvents] = React.useState<RunEvent[]>([])
  const [loadingContext, setLoadingContext] = React.useState(false)

  const streamAbortRef = React.useRef<AbortController | null>(null)
  const hydratedFromUrlRef = React.useRef(false)

  const syncUrl = React.useCallback(
    (tab: EvalTab, caseId?: string | null, rid?: string | null) => {
      if (typeof window === "undefined") return
      const params = new URLSearchParams()
      params.set("tab", tab)
      if (caseId) params.set("caseId", caseId)
      if (rid) params.set("runId", rid)
      window.history.replaceState(null, "", `/evals?${params.toString()}`)
    },
    []
  )

  const refreshCases = React.useCallback(async (signal?: AbortSignal) => {
    const list = await fetchEvalCases(signal)
    setCases(list)
    setListError(null)
    return list
  }, [])

  const refreshCaseRuns = React.useCallback(
    async (cid: string, signal?: AbortSignal) => {
      setLoadingRuns(true)
      try {
        const runs = await fetchEvalRuns(cid, 100, signal)
        setCaseRuns(runs)
        return runs
      } finally {
        if (!signal?.aborted) setLoadingRuns(false)
      }
    },
    []
  )

  const resetDetail = React.useCallback(() => {
    setSelectedRunId(null)
    setThreadId(null)
    setRunStatus(null)
    setRunMeta(null)
    setGoldSql(null)
    setGoldRows([])
    setAgentSqls([])
    setAgentProgress([])
    setJudgeSteps([])
    setScores([])
    setFinalAnswer("")
    setEvalError(null)
    setRunContext(null)
    setRunEvents([])
  }, [])

  const hydrateFromDetail = React.useCallback((detail: EvalRunDetail) => {
    setSelectedRunId(detail.run_id)
    setThreadId(detail.thread_id || null)
    setRunStatus(detail.is_live ? "running" : detail.status)
    setRunMeta({
      preset: detail.preset,
      source: detail.source,
      created_at: detail.created_at,
      latency_seconds: detail.latency_seconds,
    })
    setGoldSql(detail.gold_sql || null)
    setGoldRows(detail.gold_rows || [])
    setAgentSqls(detail.agent_sqls || [])
    setAgentProgress(detail.agent_progress || [])
    setJudgeSteps(detail.judge_steps || [])
    setScores(detail.scores || [])
    setFinalAnswer(detail.final_answer || "")
    setEvalError(detail.error_message || null)
    if (
      detail.preset === "fast" ||
      detail.preset === "balanced" ||
      detail.preset === "thorough"
    ) {
      setPreset(detail.preset)
    }
  }, [])

  const applyEvalStreamEvent = React.useCallback(
    (ev: EvalStreamEvent) => {
      if (ev.type === "eval_started") {
        const rid = typeof ev.run_id === "string" ? ev.run_id : null
        setThreadId(typeof ev.thread_id === "string" ? ev.thread_id : null)
        setSelectedRunId(rid)
        setRunStatus("running")
        setRunMeta({
          preset: typeof ev.preset === "string" ? ev.preset : undefined,
          source: "ui",
          created_at: new Date().toISOString(),
        })
        if (typeof ev.case_id === "string" && rid) {
          syncUrl("live", ev.case_id, rid)
        }
      } else if (ev.type === "gold_computed") {
        setGoldSql(typeof ev.gold_sql === "string" ? ev.gold_sql : null)
        setGoldRows(
          Array.isArray(ev.gold_rows) ? (ev.gold_rows as unknown[][]) : []
        )
      } else if (ev.type === "agent_sql") {
        setAgentSqls((prev) => [
          ...prev,
          {
            sql: String(ev.sql || ""),
            ok: Boolean(ev.ok),
            rows: Array.isArray(ev.rows) ? (ev.rows as unknown[][]) : [],
            error: typeof ev.error === "string" ? ev.error : null,
          },
        ])
      } else if (ev.type === "agent_progress") {
        const label = ev.tool
          ? `${String(ev.actor || "agent")}: ${String(ev.tool)}`
          : ev.clarification
            ? `clarify: ${String(ev.clarification)}`
            : String(ev.actor || "agent")
        setAgentProgress((prev) => [...prev, label])
      } else if (ev.type === "judge_activity") {
        setJudgeSteps((prev) => [
          ...prev,
          {
            status: String(ev.status || "running"),
            judge: typeof ev.judge === "string" ? ev.judge : undefined,
            message: typeof ev.message === "string" ? ev.message : undefined,
            value:
              typeof ev.value === "number" || typeof ev.value === "boolean"
                ? ev.value
                : undefined,
            comment: typeof ev.comment === "string" ? ev.comment : undefined,
          },
        ])
      } else if (ev.type === "eval_scores") {
        setScores(Array.isArray(ev.scores) ? (ev.scores as EvalScore[]) : [])
        setFinalAnswer(typeof ev.answer === "string" ? ev.answer : "")
      } else if (ev.type === "agent_warning") {
        setAgentProgress((prev) => [
          ...prev,
          `WARNING ${String(ev.kind || "run")}: ${String(ev.message || "")}`,
        ])
      } else if (ev.type === "eval_warning") {
        setRunStatus("error")
        setEvalError(String(ev.error || "Agent returned no final answer"))
      } else if (ev.type === "eval_finished") {
        setRunStatus((prev) => (prev === "error" ? "error" : "done"))
        setRunMeta((prev) => ({
          ...prev,
          latency_seconds:
            typeof ev.latency_seconds === "number"
              ? ev.latency_seconds
              : prev?.latency_seconds,
        }))
      } else if (ev.type === "eval_error") {
        setRunStatus("error")
        setEvalError(String(ev.error || "Unknown evaluation error"))
      }
    },
    [syncUrl]
  )

  const attachLiveEvalStream = React.useCallback(
    async (rid: string, cid: string) => {
      streamAbortRef.current?.abort()
      const controller = new AbortController()
      streamAbortRef.current = controller

      setRunning(true)
      setSelectedRunId(rid)
      setRunStatus("running")
      setGoldSql(null)
      setGoldRows([])
      setAgentSqls([])
      setAgentProgress([])
      setJudgeSteps([])
      setScores([])
      setFinalAnswer("")
      setEvalError(null)

      try {
        await streamEvalEvents({
          runId: rid,
          signal: controller.signal,
          onEvent: applyEvalStreamEvent,
        })
        if (!controller.signal.aborted) {
          await Promise.all([
            refreshCases().catch(() => undefined),
            refreshCaseRuns(cid).catch(() => undefined),
          ])
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return
        try {
          const detail = await fetchEvalRun(rid)
          hydrateFromDetail(detail)
        } catch {
          setEvalError(
            `Failed to reattach to run ${rid}: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        }
      } finally {
        if (streamAbortRef.current === controller) {
          streamAbortRef.current = null
          setRunning(false)
        }
      }
    },
    [applyEvalStreamEvent, hydrateFromDetail, refreshCaseRuns, refreshCases]
  )

  const openSavedRun = React.useCallback(
    async (targetCase: EvalCaseSummary, targetRunId: string) => {
      streamAbortRef.current?.abort()
      setRunning(false)
      setSelectedCase(targetCase)
      setActiveTab("live")
      syncUrl("live", targetCase.id, targetRunId)
      setLoadingDetail(true)
      setEvalError(null)

      try {
        const detail = await fetchEvalRun(targetRunId)
        hydrateFromDetail(detail)
        if (detail.is_live) {
          await attachLiveEvalStream(targetRunId, targetCase.id)
        }
      } catch (err) {
        setEvalError(
          `Failed to load run ${targetRunId}: ${
            err instanceof Error ? err.message : String(err)
          }`
        )
      } finally {
        setLoadingDetail(false)
      }
    },
    [attachLiveEvalStream, hydrateFromDetail, syncUrl]
  )

  // Opening a case shows its previous runs in the sidebar, with NO run auto-selected
  const inspectCase = React.useCallback(
    async (target: EvalCaseSummary) => {
      streamAbortRef.current?.abort()
      setRunning(false)
      setSelectedCase(target)
      setActiveTab("live")
      resetDetail()
      syncUrl("live", target.id, null)
      await refreshCaseRuns(target.id).catch(() => undefined)
    },
    [refreshCaseRuns, resetDetail, syncUrl]
  )

  React.useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const list = await refreshCases(controller.signal)
        if (controller.signal.aborted) return

        if (!hydratedFromUrlRef.current) {
          hydratedFromUrlRef.current = true
          const urlTab = searchParams.get("tab")
          const urlCaseId = searchParams.get("caseId")
          const urlRunId = searchParams.get("runId")

          const matchedCase = urlCaseId
            ? list.find((c) => c.id === urlCaseId) ?? null
            : null
          setSelectedCase(matchedCase)

          if (urlRunId) {
            setActiveTab("live")
            setLoadingDetail(true)
            try {
              const detail = await fetchEvalRun(urlRunId, controller.signal)
              if (controller.signal.aborted) return
              const ownerCase =
                list.find((c) => c.id === detail.case_id) ?? matchedCase
              if (ownerCase) {
                setSelectedCase(ownerCase)
                void refreshCaseRuns(ownerCase.id, controller.signal).catch(
                  () => undefined
                )
              }
              hydrateFromDetail(detail)
              if (detail.is_live && ownerCase) {
                void attachLiveEvalStream(detail.run_id, ownerCase.id)
              }
            } catch (err) {
              if (!controller.signal.aborted) {
                setEvalError(
                  `Could not restore run ${urlRunId}: ${
                    err instanceof Error ? err.message : String(err)
                  }`
                )
              }
            } finally {
              if (!controller.signal.aborted) setLoadingDetail(false)
            }
          } else if (matchedCase) {
            // Do NOT auto-open any previous run on case load; only populate sidebar
            setActiveTab(urlTab === "cases" ? "cases" : "live")
            void refreshCaseRuns(matchedCase.id, controller.signal).catch(
              () => undefined
            )
          } else if (urlTab === "live") {
            setActiveTab("live")
          }
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setListError("Failed to load benchmark cases from backend.")
        }
      } finally {
        if (!controller.signal.aborted) setLoadingCases(false)
      }
    }

    void load()
    return () => {
      controller.abort()
    }
  }, [
    attachLiveEvalStream,
    hydrateFromDetail,
    refreshCaseRuns,
    refreshCases,
    searchParams,
  ])

  React.useEffect(() => {
    return () => {
      streamAbortRef.current?.abort()
    }
  }, [])

  // Load real actors/tools, injected context, and raw RunEvents for the active eval run
  React.useEffect(() => {
    if (!selectedRunId) {
      setRunContext(null)
      setRunEvents([])
      setLoadingContext(false)
      return
    }
    const controller = new AbortController()
    setLoadingContext(true)
    Promise.all([
      fetchRunContext(selectedRunId, controller.signal).catch(() => null),
      fetchTraceEvents(selectedRunId).catch(() => []),
    ])
      .then(([ctx, evs]) => {
        if (controller.signal.aborted) return
        setRunContext(ctx)
        setRunEvents(evs)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingContext(false)
      })
    return () => controller.abort()
  }, [selectedRunId, runStatus])

  const filteredCases = React.useMemo(() => {
    return cases.filter((c) => {
      if (tierFilter !== "ALL" && c.tier !== tierFilter) return false
      if (splitFilter !== "ALL" && c.split !== splitFilter) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        return (
          c.id.toLowerCase().includes(q) || c.question.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [cases, tierFilter, splitFilter, search])

  async function handleRunEval(target: EvalCaseSummary) {
    streamAbortRef.current?.abort()
    const controller = new AbortController()
    streamAbortRef.current = controller

    setSelectedCase(target)
    setActiveTab("live")
    setRunning(true)
    resetDetail()
    setRunStatus("running")
    syncUrl("live", target.id, null)
    void refreshCaseRuns(target.id).catch(() => undefined)

    try {
      await streamEvalRun({
        caseId: target.id,
        preset,
        withLlmJudge: true,
        signal: controller.signal,
        onEvent: (ev) => {
          applyEvalStreamEvent(ev)
          if (ev.type === "eval_started") {
            void refreshCaseRuns(target.id).catch(() => undefined)
          }
        },
      })
      if (!controller.signal.aborted) {
        await Promise.all([
          refreshCases().catch(() => undefined),
          refreshCaseRuns(target.id).catch(() => undefined),
        ])
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return
      setRunStatus("error")
      setEvalError(
        `Eval failed: ${err instanceof Error ? err.message : String(err)}`
      )
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null
        setRunning(false)
      }
    }
  }

  async function handleDeleteRun(rid: string) {
    if (!selectedCase) return
    try {
      await deleteEvalRun(rid)
      await Promise.all([
        refreshCases().catch(() => undefined),
        refreshCaseRuns(selectedCase.id).catch(() => undefined),
      ])
      if (selectedRunId === rid) {
        resetDetail()
        syncUrl("live", selectedCase.id, null)
      }
    } catch (err) {
      setEvalError(
        `Failed to delete run: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  async function handleClearAllHistory() {
    setClearingAll(true)
    try {
      await clearEvalHistory()
      setCaseRuns([])
      resetDetail()
      await refreshCases().catch(() => undefined)
      syncUrl("cases", null, null)
      setActiveTab("cases")
    } catch (err) {
      setListError(
        `Failed to clear eval history: ${
          err instanceof Error ? err.message : String(err)
        }`
      )
    } finally {
      setClearingAll(false)
    }
  }

  // Prevent displaying stale context/events from a previously selected run while fetching
  const activeRunContext =
    runContext && runContext.run_id === selectedRunId ? runContext : null
  const activeRunEvents =
    runEvents.length > 0 && runEvents[0]?.run_id === selectedRunId ? runEvents : []

  const totalSavedRuns = React.useMemo(
    () => cases.reduce((acc, c) => acc + (c.run_count || 0), 0),
    [cases]
  )

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 overflow-x-hidden p-3 sm:p-5">
      {/* Compact Page Header */}
      <div className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-base font-semibold tracking-tight sm:text-lg">
            Evaluations
          </h1>
          <p className="text-xs text-muted-foreground">
            Run benchmark cases against read-only DuckDB, inspect past runs, and audit SQL &amp; judge results.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            if (val === "cases" || val === "live") {
              setActiveTab(val)
              syncUrl(
                val,
                selectedCase?.id ?? null,
                val === "live" ? selectedRunId : null
              )
            }
          }}
        >
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="cases" className="flex-1 sm:flex-initial">
              <ListChecks className="mr-1.5 h-3.5 w-3.5" />
              Cases ({filteredCases.length})
            </TabsTrigger>
            <TabsTrigger value="live" className="flex-1 sm:flex-initial">
              <History className="mr-1.5 h-3.5 w-3.5" />
              Inspector
              {selectedCase ? ` · ${selectedCase.id}` : ""}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* TAB 1: Responsive Benchmark Cases List (Zero Horizontal Overflow) */}
      {activeTab === "cases" && (
        <section className="min-w-0 space-y-3">
          {/* Clean, low-clutter filter bar using dropdowns */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID or question..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
              <select
                aria-label="Filter by tier"
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="ALL">All tiers</option>
                <option value="A">Tier A</option>
                <option value="B">Tier B</option>
                <option value="C">Tier C</option>
                <option value="D">Tier D</option>
              </select>

              <select
                aria-label="Filter by split"
                value={splitFilter}
                onChange={(e) => setSplitFilter(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="dev">dev split</option>
                <option value="test">test split</option>
                <option value="ALL">All splits</option>
              </select>

              <select
                aria-label="Evaluation mode"
                value={preset}
                onChange={(e) => setPreset(e.target.value as Preset)}
                disabled={running}
                className={SELECT_CLS}
              >
                <option value="fast">Mode: fast</option>
                <option value="balanced">Mode: balanced</option>
                <option value="thorough">Mode: thorough</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2.5 text-xs"
                onClick={() => void refreshCases().catch(() => undefined)}
                title="Refresh cases"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="ml-1.5 sm:hidden">Refresh</span>
              </Button>
              {totalSavedRuns > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 px-2.5 text-xs text-muted-foreground hover:text-destructive"
                  disabled={running || clearingAll}
                  onClick={() => void handleClearAllHistory()}
                  title="Clear all saved eval runs"
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Clear ({totalSavedRuns})
                </Button>
              )}
            </div>
          </div>

          {listError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {listError}
            </div>
          )}

          {/* Responsive row/card container */}
          <div className="min-w-0 overflow-hidden rounded-lg border bg-card">
            {loadingCases ? (
              <div className="flex items-center justify-center p-12">
                <Spinner />
              </div>
            ) : filteredCases.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">
                No benchmark cases match the current filters.
              </div>
            ) : (
              <ul className="divide-y">
                {filteredCases.map((c) => (
                  <li
                    key={c.id}
                    onClick={() => void inspectCase(c)}
                    className="group cursor-pointer px-3.5 py-3 transition-colors hover:bg-muted/40 sm:px-4"
                  >
                    <div className="flex min-w-0 flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:gap-4">
                      {/* Left: ID + Question */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {c.id}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            Tier {c.tier} · {c.split}
                          </span>
                          <span className="md:hidden">
                            <StatusDot status={c.latest_status} />
                          </span>
                        </div>
                        <p className="break-words text-xs leading-relaxed text-foreground/90 sm:text-[13px]">
                          {c.question}
                        </p>
                      </div>

                      {/* Right: Status / Scores / Actions (never overflows) */}
                      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 md:flex-nowrap md:justify-end">
                        <div className="flex min-w-0 flex-col gap-0.5 md:w-36 md:items-end md:text-right">
                          <div className="hidden md:block">
                            <StatusDot status={c.latest_status} />
                          </div>
                          <ScoreSummaryLine scores={c.latest_scores || []} />
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs"
                            onClick={(e) => {
                              e.stopPropagation()
                              void inspectCase(c)
                            }}
                          >
                            {c.run_count > 0 ? `History (${c.run_count})` : "History"}
                          </Button>
                          <Button
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            disabled={running}
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleRunEval(c)
                            }}
                          >
                            <Play className="mr-1 h-3 w-3" />
                            Run
                          </Button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: Inspector with Inner Runs Sidebar + Detail Pane */}
      {activeTab === "live" && (
        <section className="min-w-0 space-y-3">
          {!selectedCase ? (
            <div className="rounded-lg border bg-card p-10 text-center">
              <p className="text-sm font-medium text-foreground">
                No case selected
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick a question from the Cases tab to view its saved runs or execute a new evaluation.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setActiveTab("cases")
                  syncUrl("cases", null, null)
                }}
              >
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                Browse cases
              </Button>
            </div>
          ) : (
            <div className="min-w-0 overflow-hidden rounded-lg border bg-card">
              {/* Calm Case Header */}
              <div className="flex flex-col gap-3 border-b px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("cases")
                        syncUrl("cases", selectedCase.id, null)
                      }}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Cases
                    </button>
                    <span className="text-muted-foreground/40">/</span>
                    <span className="font-mono text-xs font-semibold">
                      {selectedCase.id}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      Tier {selectedCase.tier} · {selectedCase.split}
                    </span>
                  </div>
                  <h2 className="break-words text-sm font-medium leading-snug text-foreground sm:text-base">
                    {selectedCase.question}
                  </h2>
                  {selectedCase.trap_note && (
                    <p className="border-l-2 border-amber-500/70 bg-muted/30 py-1 pl-2.5 pr-2 text-xs text-muted-foreground">
                      {selectedCase.trap_note}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <select
                    aria-label="Evaluation mode"
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as Preset)}
                    disabled={running}
                    className={SELECT_CLS}
                  >
                    <option value="fast">Mode: fast</option>
                    <option value="balanced">Mode: balanced</option>
                    <option value="thorough">Mode: thorough</option>
                  </select>
                  {selectedRunId && threadId && (
                    <a
                      href={`/chat?threadId=${encodeURIComponent(threadId)}&runId=${encodeURIComponent(selectedRunId)}`}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({
                        size: "sm",
                        variant: "outline",
                        className: "h-8 text-xs",
                      })}
                    >
                      Open thread
                      <ExternalLink className="ml-1.5 h-3 w-3" />
                    </a>
                  )}
                  <Button
                    size="sm"
                    className="h-8 text-xs"
                    disabled={running}
                    onClick={() => void handleRunEval(selectedCase)}
                  >
                    {running ? (
                      <Spinner className="mr-1.5 h-3 w-3" />
                    ) : (
                      <Play className="mr-1.5 h-3 w-3" />
                    )}
                    {running ? "Running..." : "Run eval"}
                  </Button>
                </div>
              </div>

              {/* Inner Sidebar (Past Runs) + Right Detail Pane */}
              <div className="grid min-w-0 grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)]">
                {/* Inner Sidebar: Previous Runs */}
                <aside className="min-w-0 border-b bg-muted/15 lg:border-b-0 lg:border-r">
                  <div className="flex items-center justify-between border-b px-3.5 py-2.5">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <History className="h-3.5 w-3.5 text-muted-foreground" />
                      Run history ({caseRuns.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void refreshCaseRuns(selectedCase.id).catch(
                          () => undefined
                        )
                      }
                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title="Refresh runs"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="max-h-56 overflow-y-auto lg:max-h-[640px]">
                    {loadingRuns && caseRuns.length === 0 ? (
                      <div className="flex items-center justify-center p-6">
                        <Spinner className="size-4" />
                      </div>
                    ) : caseRuns.length === 0 ? (
                      <div className="p-4 text-xs text-muted-foreground">
                        No runs recorded yet. Click <strong>Run eval</strong> to start the first one.
                      </div>
                    ) : (
                      <ul className="divide-y">
                        {caseRuns.map((r) => {
                          const active = r.run_id === selectedRunId
                          return (
                            <li
                              key={r.run_id}
                              className={`relative border-l-2 transition-colors ${
                                active
                                  ? "border-l-primary bg-background"
                                  : "border-l-transparent hover:bg-muted/40"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2 px-3 py-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openSavedRun(selectedCase, r.run_id)
                                  }
                                  className="min-w-0 flex-1 space-y-1 text-left"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate font-mono text-[11px] font-medium text-foreground">
                                      {r.run_id.slice(0, 12)}
                                    </span>
                                    <StatusDot
                                      status={r.is_live ? "running" : r.status}
                                    />
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                                    <span className="font-mono">{r.preset}</span>
                                    <span>·</span>
                                    <span>{r.source}</span>
                                    <span>·</span>
                                    <span>{formatTimestamp(r.created_at)}</span>
                                  </div>
                                  {r.scores?.length > 0 && (
                                    <ScoreSummaryLine scores={r.scores} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteRun(r.run_id)}
                                  className="mt-0.5 shrink-0 rounded p-1 text-muted-foreground/70 transition-colors hover:bg-destructive/10 hover:text-destructive"
                                  title={`Delete ${r.run_id}`}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                </aside>

                {/* Right Detail Pane */}
                <div className="min-w-0 p-4 sm:p-5">
                  {loadingDetail ? (
                    <div className="flex min-h-[260px] items-center justify-center">
                      <Spinner />
                    </div>
                  ) : !selectedRunId ? (
                    <div className="flex min-h-[280px] flex-col items-center justify-center px-4 text-center">
                      <div className="mb-3 flex size-9 items-center justify-center rounded-full border bg-muted/40 text-muted-foreground">
                        <ChevronRight className="h-4 w-4" />
                      </div>
                      <p className="text-sm font-medium text-foreground">
                        Select a run to inspect its details
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                        Choose any previous run from the sidebar to review its scores, SQL comparison, and judge reasoning — or click <strong>Run eval</strong> to execute a fresh trace.
                      </p>
                    </div>
                  ) : (
                    <div className="min-w-0 space-y-5">
                      {/* Run Meta Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-xs">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-mono font-semibold text-foreground">
                            {selectedRunId}
                          </span>
                          <StatusDot status={runStatus} />
                          {runMeta?.preset && (
                            <span className="text-muted-foreground">
                              {runMeta.preset}
                            </span>
                          )}
                          {runMeta?.source && (
                            <span className="text-muted-foreground">
                              · {runMeta.source}
                            </span>
                          )}
                          {typeof runMeta?.latency_seconds === "number" &&
                            runMeta.latency_seconds > 0 && (
                              <span className="font-mono text-muted-foreground tabular-nums">
                                · {runMeta.latency_seconds}s
                              </span>
                            )}
                          {runMeta?.created_at && (
                            <span className="text-muted-foreground">
                              · {formatTimestamp(runMeta.created_at)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRun(selectedRunId)}
                          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete run
                        </button>
                      </div>

                      {evalError && (
                        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                          {evalError}
                        </div>
                      )}

                      {/* Key Scores Strip */}
                      {scores.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Scores
                          </h3>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {scores.map((s) => {
                              const isMetric =
                                s.name === "sql_calls_count" ||
                                s.name === "item_latency_s"
                              const pass = isMetric || isScorePass(s.value)
                              return (
                                <div
                                  key={s.name}
                                  className={`min-w-0 rounded-md border border-l-2 bg-muted/15 px-3 py-2.5 ${
                                    isMetric
                                      ? "border-l-border"
                                      : pass
                                        ? "border-l-emerald-500"
                                        : "border-l-destructive"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-xs text-muted-foreground">
                                      {formatScoreLabel(s.name)}
                                    </span>
                                    <span
                                      className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                                        isMetric
                                          ? "text-foreground"
                                          : pass
                                            ? "text-emerald-700 dark:text-emerald-400"
                                            : "text-destructive"
                                      }`}
                                    >
                                      {typeof s.value === "boolean"
                                        ? s.value
                                          ? "PASS"
                                          : "FAIL"
                                        : s.value}
                                    </span>
                                  </div>
                                  {s.comment && (
                                    <p className="mt-1 break-words text-[11px] leading-snug text-muted-foreground">
                                      {s.comment}
                                    </p>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {/* Actors, Tools & Actual Context Shown (visible by default) */}
                      <div className="space-y-2">
                        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Agents, tools &amp; context shown
                        </h3>
                        <div className="grid min-w-0 grid-cols-1 gap-3 rounded-md border bg-muted/15 p-3 xl:grid-cols-2">
                          {/* Left: Orchestrator & Subagent Tool Calls */}
                          <div className="min-w-0 space-y-2">
                            <div className="text-[11px] font-medium text-foreground">
                              Orchestrator &amp; subagents
                            </div>
                            {loadingContext && !activeRunContext ? (
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <Spinner className="size-3" />
                                Loading actors...
                              </div>
                            ) : !activeRunContext || activeRunContext.actors.length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                No actor trace events recorded yet for this run.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {activeRunContext.actors.map((a) => (
                                  <li
                                    key={a.actor}
                                    className="flex flex-col gap-1 rounded border bg-background/60 px-2.5 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                                  >
                                    <span className="shrink-0 font-mono text-[11px] font-medium text-foreground">
                                      {a.actor}
                                    </span>
                                    <div className="flex min-w-0 flex-wrap gap-1 sm:justify-end">
                                      {a.tools.length === 0 ? (
                                        <span className="text-[11px] text-muted-foreground">
                                          no tools called
                                        </span>
                                      ) : (
                                        a.tools.map((t) => (
                                          <span
                                            key={t.name}
                                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                              t.errors > 0
                                                ? "bg-destructive/10 text-destructive"
                                                : "bg-muted text-muted-foreground"
                                            }`}
                                          >
                                            <span>{t.name}</span>
                                            {t.count > 1 && <span>×{t.count}</span>}
                                            {t.errors > 0 && (
                                              <span>({t.errors} err)</span>
                                            )}
                                          </span>
                                        ))
                                      )}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          {/* Right: Real Context & Flags */}
                          <div className="min-w-0 space-y-2 border-t pt-3 xl:border-l xl:border-t-0 xl:pl-3 xl:pt-0">
                            <div className="text-[11px] font-medium text-foreground">
                              Context shown to agent
                            </div>
                            {!activeRunContext ? (
                              <p className="text-xs text-muted-foreground">
                                {loadingContext
                                  ? "Loading context metadata..."
                                  : "Trace context unavailable for this run."}
                              </p>
                            ) : (
                              <dl className="space-y-1.5 text-xs">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                                  <dt className="text-muted-foreground">
                                    metrics.yaml
                                  </dt>
                                  <dd
                                    className={`font-mono text-[11px] ${
                                      activeRunContext.semantic_enabled
                                        ? "text-emerald-700 dark:text-emerald-400"
                                        : "text-destructive"
                                    }`}
                                  >
                                    {activeRunContext.semantic_enabled
                                      ? "ON (current file on disk)"
                                      : "OFF"}
                                  </dd>
                                </div>
                                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                                  <dt className="text-muted-foreground">Flags</dt>
                                  <dd className="font-mono text-[11px] text-foreground">
                                    Critic {activeRunContext.flags.enable_critic ? "ON" : "OFF"} · Memory{" "}
                                    {activeRunContext.flags.enable_memory ? "ON" : "OFF"} · Clarify{" "}
                                    {activeRunContext.flags.enable_clarification ? "ON" : "OFF"}
                                  </dd>
                                </div>
                                {activeRunContext.model && (
                                  <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                                    <dt className="text-muted-foreground">Model</dt>
                                    <dd className="truncate font-mono text-[11px] text-foreground">
                                      {activeRunContext.model}
                                    </dd>
                                  </div>
                                )}
                                <div className="space-y-1 pt-0.5">
                                  <dt className="text-muted-foreground">
                                    Subagent schemas
                                  </dt>
                                  {activeRunContext.subagent_attachments.length === 0 ? (
                                    <dd className="text-[11px] text-muted-foreground">
                                      No sql_writer / critic subagent invoked.
                                    </dd>
                                  ) : (
                                    activeRunContext.subagent_attachments.map((att) => (
                                      <dd
                                        key={att.subagent_instance}
                                        className={`break-words rounded border px-2 py-1 font-mono text-[10px] ${
                                          att.mode === "fallback_all"
                                            ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                            : "bg-background/60 text-foreground"
                                        }`}
                                      >
                                        <span className="font-semibold">
                                          {att.subagent_instance}
                                        </span>{" "}
                                        ·{" "}
                                        {att.mode === "fallback_all"
                                          ? `fallback (all ${att.tables.length} tables — [TABLES: ...] missed)`
                                          : `selective (${att.tables.join(", ")})`}
                                      </dd>
                                    ))
                                  )}
                                </div>
                                <p className="pt-0.5 text-[10px] text-muted-foreground">
                                  Open <span className="font-mono">context/</span> in the terminal below to inspect the exact YAML and attached JSON schemas.
                                </p>
                              </dl>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Compact Judge Activity (Tier C / D) */}
                      {(judgeSteps.length > 0 ||
                        selectedCase.tier === "C" ||
                        selectedCase.tier === "D") && (
                        <div className="space-y-2">
                          <h3 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            <Scale className="h-3.5 w-3.5" />
                            Judge activity
                          </h3>
                          <div className="rounded-md border bg-muted/15 p-3">
                            {judgeSteps.length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                {running
                                  ? "Waiting for agent run to complete before invoking judge..."
                                  : "No judge steps recorded for this run."}
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {judgeSteps.map((st, i) => (
                                  <div
                                    key={i}
                                    className="flex items-start justify-between gap-3 border-b pb-2 text-xs last:border-b-0 last:pb-0"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-mono font-medium text-foreground">
                                        {st.judge || "judge"}
                                      </span>
                                      <p className="mt-0.5 break-words text-muted-foreground">
                                        {st.message || st.comment}
                                      </p>
                                    </div>
                                    {st.value !== undefined && (
                                      <span
                                        className={`shrink-0 font-mono text-xs font-semibold ${
                                          isScorePass(st.value)
                                            ? "text-emerald-700 dark:text-emerald-400"
                                            : "text-destructive"
                                        }`}
                                      >
                                        {typeof st.value === "boolean"
                                          ? st.value
                                            ? "PASS"
                                            : "FAIL"
                                          : st.value}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Gold vs Agent SQL Comparison (Side-by-Side Queries, then Results) */}
                      {(goldSql || agentSqls.length > 0) && (
                        <div className="space-y-3">
                          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            SQL comparison (expected vs. generated)
                          </h3>
                          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="min-w-0 rounded-md border border-l-2 border-l-emerald-500 p-3">
                              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-foreground">
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                                Expected gold SQL
                              </div>
                              {goldSql ? (
                                <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/60 p-2.5 font-mono text-[11px] leading-relaxed">
                                  {goldSql}
                                </pre>
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  No gold SQL for Tier {selectedCase.tier}.
                                </p>
                              )}
                            </div>

                            <div className="min-w-0 rounded-md border border-l-2 border-l-sky-500 p-3">
                              <div className="mb-2 flex items-center justify-between gap-2 text-xs font-medium text-foreground">
                                <span>
                                  Agent generated SQL ({agentSqls.length}{" "}
                                  {agentSqls.length === 1 ? "query" : "queries"})
                                </span>
                              </div>
                              {agentSqls.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                  {running
                                    ? "Waiting for sql_writer..."
                                    : "No SQL executed."}
                                </p>
                              ) : (
                                <div className="space-y-2.5">
                                  {agentSqls.map((q, idx) => (
                                    <div key={idx} className="min-w-0 space-y-1">
                                      <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                                        <span>Query #{idx + 1}</span>
                                        <span className={q.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
                                          {q.ok ? "OK" : "ERROR"}
                                        </span>
                                      </div>
                                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/60 p-2.5 font-mono text-[11px] leading-relaxed">
                                        {q.sql}
                                      </pre>
                                      {q.error && (
                                        <p className="break-words text-[11px] text-destructive">
                                          {q.error}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <h3 className="pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Result rows comparison
                          </h3>
                          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="min-w-0 rounded-md border p-3">
                              <div className="mb-2 text-xs font-medium text-foreground">
                                Gold result ({goldRows.length} rows)
                              </div>
                              {goldRows.length > 0 ? (
                                <pre className="max-h-56 overflow-auto rounded bg-muted/40 p-2.5 font-mono text-[11px]">
                                  {JSON.stringify(goldRows.slice(0, 20), null, 2)}
                                </pre>
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  No gold rows recorded.
                                </p>
                              )}
                            </div>

                            <div className="min-w-0 rounded-md border p-3">
                              <div className="mb-2 text-xs font-medium text-foreground">
                                Agent result
                              </div>
                              {agentSqls.length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                  {running ? "Waiting for results..." : "No results recorded."}
                                </p>
                              ) : (
                                <div className="space-y-2.5">
                                  {agentSqls.map((q, idx) => (
                                    <div key={idx} className="min-w-0 space-y-1">
                                      <div className="text-[10px] font-mono text-muted-foreground">
                                        Query #{idx + 1} ({q.rows?.length ?? 0} rows)
                                      </div>
                                      {q.error ? (
                                        <p className="break-words text-[11px] text-destructive">
                                          {q.error}
                                        </p>
                                      ) : (
                                        <pre className="max-h-56 overflow-auto rounded bg-muted/40 p-2.5 font-mono text-[11px]">
                                          {JSON.stringify((q.rows || []).slice(0, 20), null, 2)}
                                        </pre>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Steps & Final Answer (Markdown rendered) */}
                      {(agentProgress.length > 0 || finalAnswer) && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            Execution trace &amp; final answer
                          </h3>
                          <div className="space-y-3 rounded-md border bg-muted/15 p-3 sm:p-4">
                            {agentProgress.length > 0 && (
                              <p className="break-words border-b pb-2.5 font-mono text-[11px] text-muted-foreground">
                                {agentProgress.join("  →  ")}
                              </p>
                            )}
                            {finalAnswer && (
                              <div className="min-w-0 text-sm">
                                <MarkdownAnswer content={finalAnswer} />
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Terminal & Real Context / Logs (same widget as /chat) */}
                      <div className="space-y-2">
                        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Terminal &amp; context files
                        </h3>
                        <FileTreeTerminal
                          events={activeRunEvents}
                          runId={selectedRunId}
                          mode="live"
                          context={activeRunContext}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
