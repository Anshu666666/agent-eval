"use client"

import * as React from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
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
import { TestResults, type TestSuiteGroup } from "@/components/ai-elements/test-results"
import { runSmokeTests } from "@/lib/backend"
import {
  ABLATION_CHART_DATA,
  DEFAULT_SMOKE_SUITE,
  EVAL_SUITES,
} from "@/lib/showcase-data"
import type { BackendMode, SmokeSuiteResult } from "@/lib/types"
import { InfoIcon, PlayIcon, RefreshCwIcon } from "lucide-react"

const evalChartConfig = {
  execMatch: {
    label: "SQL Execution Match (%)",
    color: "#2563eb",
  },
  semanticCompliance: {
    label: "Semantic Contract (%)",
    color: "#0d9488",
  },
} satisfies ChartConfig

const EVAL_MATRIX = [
  {
    tier: "Tier A",
    scope: "Single / Multi-Join",
    checks: "Revenue, state filtering, date range extraction",
    guardrail: "Excludes canceled & unavailable orders",
  },
  {
    tier: "Tier B",
    scope: "Chart & Multi-Part",
    checks: "Top-K + category translation + Plotly HTML generation",
    guardrail: "AST sandbox checks + headless subplot rendering",
  },
  {
    tier: "Tier C",
    scope: "Fan-Out & Subagent Audit",
    checks: "order_items (N) x order_payments (M) inflation defense",
    guardrail: "Critic agent blocks un-aggregated payment joins",
  },
  {
    tier: "Tier D",
    scope: "Clarification & Abstention",
    checks: "Unanswerable columns (e.g. cost/profit margin) & ambiguous timeframes",
    guardrail: "Explicitly refuses fabrication & triggers Questionnaire HITL",
  },
]

interface EvalsPanelProps {
  mode: BackendMode
}

export function EvalsPanel({ mode }: EvalsPanelProps) {
  const [running, setRunning] = React.useState(false)
  const [liveSmokeResult, setLiveSmokeResult] =
    React.useState<SmokeSuiteResult | null>(null)

  const suites: TestSuiteGroup[] = React.useMemo(() => {
    if (liveSmokeResult) {
      return [
        {
          name: "tests/test_smoke.py (Live FastAPI)",
          tests: liveSmokeResult.cases,
        },
        ...EVAL_SUITES.slice(1),
      ]
    }
    return EVAL_SUITES
  }, [liveSmokeResult])

  const duration = liveSmokeResult?.duration ?? DEFAULT_SMOKE_SUITE.duration

  const handleRunSmoke = async () => {
    setRunning(true)
    try {
      if (mode === "live") {
        const res = await runSmokeTests()
        setLiveSmokeResult(res)
        toast.add({
          title: res.ok ? "Smoke tests passed" : "Smoke tests failed",
          description: `${res.passed}/${res.total} passed in ${res.duration}`,
          type: res.ok ? "success" : "error",
        })
      } else {
        await new Promise((r) => setTimeout(r, 450))
        setLiveSmokeResult(DEFAULT_SMOKE_SUITE)
        toast.add({
          title: "Sandbox smoke suite verified",
          description: `${DEFAULT_SMOKE_SUITE.passed}/${DEFAULT_SMOKE_SUITE.total} checks simulated. Switch to Live FastAPI to run pytest.`,
          type: "info",
        })
      }
    } catch (err) {
      toast.add({
        title: "Smoke test runner error",
        description: err instanceof Error ? err.message : "Failed to reach API",
        type: "error",
      })
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
      <Alert className="border-sky-500/30 bg-sky-500/5">
        <InfoIcon className="text-sky-600 dark:text-sky-400" />
        <AlertTitle>
          {mode === "live"
            ? "Connected to FastAPI Smoke Endpoint"
            : "Sandbox Evaluation Mode"}
        </AlertTitle>
        <AlertDescription>
          {mode === "live"
            ? "Clicking Run Smoke Tests invokes POST /api/tests/smoke on the backend."
            : "Showing pre-populated guardrail & semantic layer results alongside an intentional failure example. Switch to Live mode in the top bar after confirming FastAPI connection."}
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Test Results AI Element */}
        <Card>
          <CardHeader className="border-b">
            <CardTitle>Automated Test Suite</CardTitle>
            <CardDescription>
              Guardrail, DuckDB read-only, and semantic layer assertions
            </CardDescription>
            <CardAction>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={running}
                onClick={handleRunSmoke}
              >
                {running ? (
                  <Spinner data-icon="inline-start" className="text-emerald-600 dark:text-emerald-400" />
                ) : liveSmokeResult ? (
                  <RefreshCwIcon data-icon="inline-start" className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <PlayIcon data-icon="inline-start" className="text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{running ? "Running…" : "Run Smoke Tests"}</span>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <TestResults suites={suites} duration={duration} defaultOpen />
          </CardContent>
        </Card>

        {/* Ablation Performance Chart */}
        <Card>
          <CardHeader className="border-b">
            <CardTitle>Ablation Accuracy vs Semantic Guardrails</CardTitle>
            <CardDescription>
              Comparison across Fast, Balanced, and Thorough effort presets
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <ChartContainer config={evalChartConfig} className="h-64 w-full">
              <BarChart data={ABLATION_CHART_DATA} accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="config"
                  tickLine={false}
                  tickMargin={10}
                  axisLine={false}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar
                  dataKey="execMatch"
                  fill="var(--color-execMatch)"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="semanticCompliance"
                  fill="var(--color-semanticCompliance)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* Tiered Evaluation Rubric */}
      <Card>
        <CardHeader className="border-b">
          <CardTitle>Evaluation Benchmark Tiers</CardTitle>
          <CardDescription>
            Deterministic SQL, semantic contract, and HITL criteria evaluated by the suite
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">Tier</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Primary Assertions</TableHead>
                <TableHead>Critic / Safety Guardrail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {EVAL_MATRIX.map((row) => (
                <TableRow key={row.tier}>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        row.tier === "Tier A"
                          ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                          : row.tier === "Tier B"
                            ? "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                            : row.tier === "Tier C"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      }
                    >
                      {row.tier}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-medium">{row.scope}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.checks}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.guardrail}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
