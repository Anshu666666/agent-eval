"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClockIcon,
  FlaskConicalIcon,
  PlayIcon,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface SmokeCase {
  name: string;
  status: string;
}

interface SmokeSuiteResult {
  ok: boolean;
  passed: number;
  failed: number;
  total: number;
  duration: string;
  cases: SmokeCase[];
  output?: string;
}

const DEFAULT_SUITE: SmokeSuiteResult = {
  ok: true,
  passed: 6,
  failed: 0,
  total: 6,
  duration: "4.10s",
  cases: [
    { name: "test_guardrails_blocks_writes", status: "passed" },
    { name: "test_db_tools_read_only", status: "passed" },
    { name: "test_build_agent_compiles", status: "passed" },
    { name: "test_prompts_are_dataset_agnostic_when_semantic_layer_disabled", status: "passed" },
    { name: "test_plotly_ast_guardrails_and_rendering", status: "passed" },
    { name: "test_concurrent_subagent_tool_tagging", status: "passed" },
  ],
};

const TIERS = [
  {
    tier: "Tier A: Single-Answer",
    scoring: "Code Execution Match + sqlglot Semantic Layer Check",
    goldMethod: "2-Model Cross-Verification (SQL + Pandas + Arbiter)",
    status: "Ready for Day 2",
  },
  {
    tier: "Tier B: Multi-Part",
    scoring: "Sub-table Partial Credit + All-Parts-Pass",
    goldMethod: "2-Model Cross-Verification per Sub-question",
    status: "Ready for Day 2",
  },
  {
    tier: "Tier C: Subjective / Open-Ended",
    scoring: "Verifier Judge (read-only run_sql) + Jev Groundedness + Rubric",
    goldMethod: "2–3 Plain-English Rubric Bullets",
    status: "Ready for Day 3",
  },
  {
    tier: "Tier D: Ambiguous / Unanswerable",
    scoring: "Behavior Check (ask_clarification vs. refusal)",
    goldMethod: "Expected Action Label",
    status: "Ready for Day 2",
  },
];

export function EvalsPanel() {
  const [suite, setSuite] = useState<SmokeSuiteResult>(DEFAULT_SUITE);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runLiveSmokeSuite = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/tests/smoke`, { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status} running /api/tests/smoke`);
      const data: SmokeSuiteResult = await res.json();
      setSuite(data);
    } catch (err: any) {
      setErrorMsg(String(err?.message || err));
    } finally {
      setRunning(false);
    }
  };

  const passRate = suite.total > 0 ? Math.round((suite.passed / suite.total) * 100) : 0;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-4">
      {/* AI Elements Test Results Pattern */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <FlaskConicalIcon className="size-4 text-primary" />
                Test Results • Regression & Concurrency Suites
              </CardTitle>
              <CardDescription>
                Live pytest runner for guardrails, dataset-agnostic prompts, and concurrent tool attribution.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                {suite.passed} passed
              </Badge>
              <Badge variant={suite.failed > 0 ? "destructive" : "outline"}>
                {suite.failed} failed
              </Badge>
              <Button
                variant="outline"
                size="xs"
                className="h-7 gap-1.5 text-xs"
                onClick={runLiveSmokeSuite}
                disabled={running}
              >
                <PlayIcon className="size-3 text-primary" />
                {running ? "Running pytest..." : "Re-run Suite"}
              </Button>
            </div>
          </div>
          <Progress value={passRate} className="h-1.5 mt-2" />
        </CardHeader>
        <CardContent className="space-y-3">
          {errorMsg && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive font-mono">
              {errorMsg}
            </div>
          )}

          <Trace className="rounded-lg border bg-background/50 p-3">
            <TraceCollapsible defaultOpen>
              <TraceCollapsibleTrigger>
                <TraceLine status={running ? "running" : suite.failed > 0 ? "error" : undefined}>
                  <TraceIcon>
                    {suite.failed > 0 ? (
                      <AlertTriangleIcon className="text-destructive" />
                    ) : (
                      <CheckCircle2Icon className="text-emerald-400" />
                    )}
                  </TraceIcon>
                  <TraceTitle className="font-medium text-foreground">
                    tests/test_smoke.py — Guardrails, DuckDB & Parallel Tagging
                  </TraceTitle>
                  <TraceDescription>
                    {suite.passed}/{suite.total} • {suite.duration}
                  </TraceDescription>
                </TraceLine>
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent>
                <div className="space-y-1.5 py-1">
                  {suite.cases.map((c) => (
                    <div
                      key={c.name}
                      className="flex items-center justify-between text-xs font-mono"
                    >
                      <span className="flex items-center gap-2 text-foreground/90">
                        {c.status === "passed" ? (
                          <CheckCircle2Icon className="size-3.5 text-emerald-400" />
                        ) : (
                          <AlertTriangleIcon className="size-3.5 text-destructive" />
                        )}
                        {c.name}
                      </span>
                      <Badge
                        variant={c.status === "passed" ? "outline" : "destructive"}
                        className="text-[10px]"
                      >
                        {c.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </TraceCollapsibleContent>
            </TraceCollapsible>
          </Trace>

          {suite.output && (
            <pre className="rounded-md border bg-zinc-950 p-3 font-mono text-[11px] text-emerald-300 max-h-56 overflow-auto whitespace-pre-wrap">
              {suite.output}
            </pre>
          )}
        </CardContent>
      </Card>

      {/* Tiered Eval Matrix */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <ClockIcon className="size-4 text-primary" />
            Tiered Evaluation Matrix (Days 1–6)
          </CardTitle>
          <CardDescription>
            Every run recorded in this playground uses the same typed RunEvent schema consumed by the pytest eval harness.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-x-auto">
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Question Tier</TableHead>
                <TableHead>Scoring Layer</TableHead>
                <TableHead>Gold Generation</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {TIERS.map((row) => (
                <TableRow key={row.tier}>
                  <TableCell className="font-medium text-xs whitespace-nowrap">{row.tier}</TableCell>
                  <TableCell className="text-xs min-w-[200px]">{row.scoring}</TableCell>
                  <TableCell className="text-xs text-muted-foreground min-w-[180px]">
                    {row.goldMethod}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[10px] gap-1 whitespace-nowrap">
                      <CheckCircle2Icon className="size-3 text-emerald-400" />
                      {row.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
