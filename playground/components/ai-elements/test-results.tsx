"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ui/code-block"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import type { SmokeCase } from "@/lib/types"
import {
  CheckCircle2Icon,
  CircleMinusIcon,
  FlaskConicalIcon,
  XCircleIcon,
} from "lucide-react"

export interface TestSuiteGroup {
  name: string
  tests: SmokeCase[]
}

interface TestResultsProps {
  suites: TestSuiteGroup[]
  duration?: string
  defaultOpen?: boolean
}

export function TestResults({
  suites,
  duration = "4.1s",
  defaultOpen = true,
}: TestResultsProps) {
  const [rootOpen, setRootOpen] = React.useState(defaultOpen)

  const summary = React.useMemo(() => {
    let passed = 0
    let failed = 0
    let skipped = 0
    for (const suite of suites) {
      for (const tc of suite.tests) {
        if (tc.status === "passed") passed++
        else if (tc.status === "skipped") skipped++
        else failed++
      }
    }
    return {
      passed,
      failed,
      skipped,
      total: passed + failed + skipped,
    }
  }, [suites])

  const hasFailures = summary.failed > 0

  return (
    <Trace className="w-full">
      <TraceCollapsible open={rootOpen} onOpenChange={setRootOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={hasFailures ? "error" : undefined}>
            <TraceIcon>
              <FlaskConicalIcon />
            </TraceIcon>
            <TraceTitle>
              Test Results: {summary.passed} passed
              {summary.failed > 0 ? `, ${summary.failed} failed` : ""} (
              {summary.total} total)
            </TraceTitle>
            <TraceDescription>{duration}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent>
          <div className="flex flex-col gap-3">
            {suites.map((suite) => {
              const suiteFailed = suite.tests.some(
                (t) => t.status === "failed" || t.status === "error"
              )
              const suitePassed = suite.tests.filter(
                (t) => t.status === "passed"
              ).length

              return (
                <SuiteItem
                  key={suite.name}
                  suite={suite}
                  suiteFailed={suiteFailed}
                  suitePassed={suitePassed}
                />
              )
            })}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

function SuiteItem({
  suite,
  suiteFailed,
  suitePassed,
}: {
  suite: TestSuiteGroup
  suiteFailed: boolean
  suitePassed: number
}) {
  const [open, setOpen] = React.useState(true)

  return (
    <TraceCollapsible open={open} onOpenChange={setOpen}>
      <TraceCollapsibleTrigger>
        <TraceLine status={suiteFailed ? "error" : undefined}>
          <TraceIcon>
            {suiteFailed ? (
              <XCircleIcon />
            ) : (
              <CheckCircle2Icon className="text-emerald-600 dark:text-emerald-400" />
            )}
          </TraceIcon>
          <TraceTitle className="font-mono text-xs">{suite.name}</TraceTitle>
          <TraceDescription>
            {suitePassed}/{suite.tests.length} passed
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>

      <TraceCollapsibleContent>
        <Trace>
          {suite.tests.map((test) => {
            const isFailed = test.status === "failed" || test.status === "error"
            const isSkipped = test.status === "skipped"

            return (
              <div key={test.name} className="flex flex-col gap-2">
                <TraceLine status={isFailed ? "error" : undefined}>
                  <TraceIcon>
                    {isFailed ? (
                      <XCircleIcon />
                    ) : isSkipped ? (
                      <CircleMinusIcon className="text-amber-500" />
                    ) : (
                      <CheckCircle2Icon className="text-emerald-600 dark:text-emerald-400" />
                    )}
                  </TraceIcon>
                  <TraceTitle className="font-mono text-xs text-foreground">
                    {test.name}
                  </TraceTitle>
                  <Badge
                    variant={isFailed ? "destructive" : "outline"}
                    className={
                      isFailed
                        ? "h-4 px-1.5 text-[10px] capitalize"
                        : isSkipped
                          ? "h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 capitalize dark:text-amber-300"
                          : "h-4 border-emerald-500/40 bg-emerald-500/10 px-1.5 text-[10px] text-emerald-700 capitalize dark:text-emerald-300"
                    }
                  >
                    {test.status}
                  </Badge>
                </TraceLine>

                {test.error && (
                  <CodeBlock variant="destructive" size="sm" className="ml-6">
                    <CodeBlockHeader>
                      <CodeBlockTitle>Assertion Failure</CodeBlockTitle>
                      <CodeBlockActions>
                        <CodeBlockCopyButton value={test.error} />
                      </CodeBlockActions>
                    </CodeBlockHeader>
                    <CodeBlockContent wrap lineNumbers>
                      {test.error.split("\n").map((line, i) => (
                        <CodeBlockLine key={i} variant="removed">
                          {line}
                        </CodeBlockLine>
                      ))}
                    </CodeBlockContent>
                  </CodeBlock>
                )}
              </div>
            )
          })}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}
