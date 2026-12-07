"use client"

import * as React from "react"
import { ExternalLink, Play, Scale, Search, ShieldCheck, Sparkles } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { toast } from "@/components/ui/toast"

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000"

type EvalCase = {
  id: string
  tier: string
  split: string
  question: string
  expected_action: string
  has_gold_sql: boolean
  rubric: string[]
  semantic_metric?: string | null
  trap_note: string
}

type EvalScore = {
  name: string
  value: number | boolean
  comment: string
}

type JudgeStep = {
  status: string
  judge?: string
  message?: string
  value?: number | boolean
  comment?: string
}

export function EvalsPanel({ mode: _mode }: { mode?: string } = {}) {
  const [cases, setCases] = React.useState<EvalCase[]>([])
  const [loadingCases, setLoadingCases] = React.useState(true)
  const [tierFilter, setTierFilter] = React.useState<string>("ALL")
  const [splitFilter, setSplitFilter] = React.useState<string>("dev")
  const [search, setSearch] = React.useState("")
  const [preset, setPreset] = React.useState<"fast" | "balanced" | "thorough">("fast")

  const [selectedCase, setSelectedCase] = React.useState<EvalCase | null>(null)
  const [running, setRunning] = React.useState(false)
  const [threadId, setThreadId] = React.useState<string | null>(null)
  const [goldSql, setGoldSql] = React.useState<string | null>(null)
  const [goldRows, setGoldRows] = React.useState<unknown[][]>([])
  const [agentSqls, setAgentSqls] = React.useState<Array<{ sql: string; ok: boolean; rows: unknown[][]; error?: string }>>([])
  const [agentProgress, setAgentProgress] = React.useState<string[]>([])
  const [judgeSteps, setJudgeSteps] = React.useState<JudgeStep[]>([])
  const [scores, setScores] = React.useState<EvalScore[]>([])
  const [finalAnswer, setFinalAnswer] = React.useState<string>("")

  React.useEffect(() => {
    let mounted = true
    fetch(`${BACKEND_URL}/api/evals/cases`)
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return
        const list = (data.cases || []) as EvalCase[]
        setCases(list)
        if (list.length > 0) setSelectedCase(list[0])
      })
      .catch(() => setFinalAnswer("Failed to load benchmark cases from backend."))
      .finally(() => {
        if (mounted) setLoadingCases(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  const filteredCases = React.useMemo(() => {
    return cases.filter((c) => {
      if (tierFilter !== "ALL" && c.tier !== tierFilter) return false
      if (splitFilter !== "ALL" && c.split !== splitFilter) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        return c.id.toLowerCase().includes(q) || c.question.toLowerCase().includes(q)
      }
      return true
    })
  }, [cases, tierFilter, splitFilter, search])

  async function handleRunEval(target: EvalCase) {
    setSelectedCase(target)
    setRunning(true)
    setThreadId(null)
    setGoldSql(null)
    setGoldRows([])
    setAgentSqls([])
    setAgentProgress([])
    setJudgeSteps([])
    setScores([])
    setFinalAnswer("")

    try {
      const res = await fetch(`${BACKEND_URL}/api/evals/run/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ case_id: target.id, preset, with_llm_judge: true }),
      })
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split("\n\n")
        buffer = lines.pop() || ""

        for (const chunk of lines) {
          const line = chunk.trim()
          if (!line.startsWith("data: ")) continue
          const ev = JSON.parse(line.slice(6))
          if (ev.type === "eval_started") {
            setThreadId(ev.thread_id)
          } else if (ev.type === "gold_computed") {
            setGoldSql(ev.gold_sql || null)
            setGoldRows(ev.gold_rows || [])
          } else if (ev.type === "agent_sql") {
            setAgentSqls((prev) => [...prev, { sql: ev.sql, ok: ev.ok, rows: ev.rows || [], error: ev.error }])
          } else if (ev.type === "agent_progress") {
            const label = ev.tool ? `${ev.actor}: ${ev.tool}` : ev.clarification ? `clarify: ${ev.clarification}` : ev.actor
            setAgentProgress((prev) => [...prev, label])
          } else if (ev.type === "judge_activity") {
            setJudgeSteps((prev) => [...prev, ev])
          } else if (ev.type === "eval_scores") {
            setScores(ev.scores || [])
            setFinalAnswer(ev.answer || "")
          }
        }
      }
      setFinalAnswer((prev) => prev || `Evaluation finished for ${target.id}`)
    } catch (err) {
      setFinalAnswer(`Eval failed: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-4 p-4">
      {/* Header & Controls */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Sparkles className="h-4 w-4 text-primary" />
                Live Evaluation Playground
              </CardTitle>
              <CardDescription>
                Trigger any of the 100 Olist benchmark cases live, compare Gold vs. Agent SQL tables, inspect LLM Judge activity, and open the full thread.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {(["fast", "balanced", "thorough"] as const).map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={preset === p ? "default" : "outline"}
                  onClick={() => setPreset(p)}
                  disabled={running}
                >
                  {p}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2 pt-0">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search case ID or question..."
              className="pl-8"
            />
          </div>
          <div className="flex items-center gap-1">
            {["ALL", "A", "B", "C", "D"].map((t) => (
              <Button key={t} size="sm" variant={tierFilter === t ? "secondary" : "ghost"} onClick={() => setTierFilter(t)}>
                Tier {t}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {["dev", "test", "ALL"].map((s) => (
              <Button key={s} size="sm" variant={splitFilter === s ? "secondary" : "ghost"} onClick={() => setSplitFilter(s)}>
                {s}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: 100-Case Benchmark List */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Benchmark Cases ({filteredCases.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-[560px] overflow-y-auto p-0">
            {loadingCases ? (
              <div className="flex items-center justify-center p-8">
                <Spinner />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[90px]">ID</TableHead>
                    <TableHead>Question</TableHead>
                    <TableHead className="w-[70px] text-right">Run</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCases.map((c) => (
                    <TableRow
                      key={c.id}
                      className={selectedCase?.id === c.id ? "bg-muted/50" : "cursor-pointer"}
                      onClick={() => setSelectedCase(c)}
                    >
                      <TableCell className="font-mono text-xs">
                        <div>{c.id}</div>
                        <div className="mt-1 flex gap-1">
                          <Badge variant="outline" className="text-[10px]">
                            {c.tier}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {c.split}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs leading-snug">{c.question}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={running}
                          onClick={(e) => {
                            e.stopPropagation()
                            handleRunEval(c)
                          }}
                          title={`Run ${c.id}`}
                        >
                          <Play className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Right: Live Eval Runner, Gold vs Agent, Compact Judge Activity */}
        <div className="space-y-4 lg:col-span-7">
          {selectedCase && (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {selectedCase.id} — Tier {selectedCase.tier} ({selectedCase.split})
                    </CardTitle>
                    <CardDescription className="mt-1 text-foreground">
                      {selectedCase.question}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {threadId && (
                      <a
                        href={`/?thread=${encodeURIComponent(threadId)}`}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ size: "sm", variant: "outline" })}
                      >
                        Open Live Thread <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                      </a>
                    )}
                    <Button size="sm" onClick={() => handleRunEval(selectedCase)} disabled={running}>
                      {running ? <Spinner className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
                      {running ? "Running..." : "Run Eval"}
                    </Button>
                  </div>
                </div>
                {selectedCase.trap_note && (
                  <p className="mt-2 rounded bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
                    <strong>Trap note:</strong> {selectedCase.trap_note}
                  </p>
                )}
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Live Scores */}
                {scores.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {scores.map((s) => {
                      const pass = s.value === true || (typeof s.value === "number" && s.value >= 0.8)
                      return (
                        <div key={s.name} className="rounded-md border p-2.5">
                          <div className="flex items-center justify-between text-xs font-medium">
                            <span className="truncate">{s.name}</span>
                            <Badge variant={pass ? "default" : "destructive"}>
                              {typeof s.value === "boolean" ? (s.value ? "PASS" : "FAIL") : s.value}
                            </Badge>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{s.comment}</p>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Compact LLM Judge Activity Panel (Tier C / D) */}
                {(judgeSteps.length > 0 || selectedCase.tier === "C" || selectedCase.tier === "D") && (
                  <div className="rounded-md border bg-muted/20 p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold">
                      <Scale className="h-3.5 w-3.5 text-primary" />
                      LLM & Verifier Judge Activity
                    </div>
                    {judgeSteps.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {running ? "Waiting for agent to finish before running judge..." : "Run this Tier C/D case to stream judge verification steps."}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {judgeSteps.map((st, i) => (
                          <div key={i} className="flex items-start justify-between gap-2 rounded bg-background/80 px-2 py-1.5 text-xs">
                            <div>
                              <span className="font-mono font-medium">{st.judge || "judge"}</span>:{" "}
                              <span className="text-muted-foreground">{st.message || st.comment}</span>
                            </div>
                            {st.value !== undefined && (
                              <Badge variant={st.value ? "default" : "destructive"}>{String(st.value)}</Badge>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Gold vs Agent Result Comparison (Tier A / B) */}
                {(goldSql || agentSqls.length > 0) && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded-md border p-2.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                        Gold SQL & Result ({goldRows.length} rows)
                      </div>
                      {goldSql && (
                        <pre className="mb-2 max-h-24 overflow-auto rounded bg-muted p-2 text-[11px]">{goldSql}</pre>
                      )}
                      {goldRows.length > 0 && (
                        <pre className="max-h-36 overflow-auto rounded bg-muted/60 p-2 text-[11px]">
                          {JSON.stringify(goldRows.slice(0, 10), null, 2)}
                        </pre>
                      )}
                    </div>

                    <div className="rounded-md border p-2.5">
                      <div className="mb-1.5 text-xs font-semibold">
                        Agent SQL & Result ({agentSqls.length} queries)
                      </div>
                      {agentSqls.map((q, idx) => (
                        <div key={idx} className="mb-2">
                          <pre className="max-h-24 overflow-auto rounded bg-muted p-2 text-[11px]">{q.sql}</pre>
                          {q.error ? (
                            <p className="mt-1 text-[11px] text-destructive">{q.error}</p>
                          ) : (
                            <pre className="mt-1 max-h-28 overflow-auto rounded bg-muted/60 p-2 text-[11px]">
                              {JSON.stringify(q.rows.slice(0, 10), null, 2)}
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Agent Progress & Final Answer */}
                {(agentProgress.length > 0 || finalAnswer) && (
                  <div className="rounded-md border p-2.5 text-xs">
                    {agentProgress.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1">
                        {agentProgress.map((p, i) => (
                          <Badge key={i} variant="outline" className="text-[10px]">
                            {p}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {finalAnswer && <p className="whitespace-pre-wrap text-muted-foreground">{finalAnswer}</p>}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
