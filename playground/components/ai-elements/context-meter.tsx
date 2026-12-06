"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import type { ChatTurn, FreeModel } from "@/lib/types"

interface ContextMeterProps {
  turns: ChatTurn[]
  selectedModel?: FreeModel
  draftText?: string
}

function estimateTokensFromChars(chars: number): number {
  return Math.max(0, Math.round(chars / 3.8))
}

function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`
  return String(value)
}

export function ContextMeter({
  turns,
  selectedModel,
  draftText = "",
}: ContextMeterProps) {
  const stats = React.useMemo(() => {
    let promptChars = draftText.length + 1400
    let traceChars = 0
    let toolChars = 0
    let answerChars = 0
    let realTotalTokens = 0
    let realContextTokens = 0

    for (const turn of turns) {
      promptChars += turn.question.length
      answerChars += turn.answer.length
      for (const ev of turn.events) {
        if (ev.event_type === "run_finished") {
          const tu = ev.payload?.token_usage as
            | Record<string, unknown>
            | undefined
          if (tu) {
            realTotalTokens += Number(tu.total_tokens || 0)
            if (Number(tu.context_tokens || 0) > 0) {
              realContextTokens = Number(tu.context_tokens)
            }
          }
        }
        if (ev.event_type === "reasoning" || ev.event_type === "plan_updated") {
          traceChars += JSON.stringify(ev.payload).length
        } else if (
          ev.event_type === "sql_executed" ||
          ev.event_type === "tool_call_started" ||
          ev.event_type === "tool_call_finished" ||
          ev.event_type === "subagent_started" ||
          ev.event_type === "subagent_finished"
        ) {
          toolChars += JSON.stringify(ev.payload).length
        }
      }
    }

    const promptTokens = estimateTokensFromChars(promptChars)
    const traceTokens = estimateTokensFromChars(traceChars)
    const toolTokens = estimateTokensFromChars(toolChars)
    const answerTokens = estimateTokensFromChars(answerChars)
    const estimatedUsed = promptTokens + traceTokens + toolTokens + answerTokens
    const totalUsed = realContextTokens > 0 ? realContextTokens : estimatedUsed
    const capacity = selectedModel?.context_length ?? 128_000
    const pct = Math.min(100, Math.round((totalUsed / capacity) * 1000) / 10)

    return {
      promptTokens,
      traceTokens,
      toolTokens,
      answerTokens,
      totalUsed,
      realTotalTokens,
      isActual: realContextTokens > 0,
      capacity,
      pct,
    }
  }, [turns, selectedModel, draftText])

  const radius = 6
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - Math.min(stats.pct, 100) / 100)

  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 tabular-nums"
            aria-label="Inspect model context window usage"
          />
        }
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          aria-hidden="true"
          className="shrink-0 -rotate-90"
        >
          <circle
            cx="8"
            cy="8"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="text-muted-foreground/25"
          />
          <circle
            cx="8"
            cy="8"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className={
              stats.pct >= 80
                ? "text-destructive transition-all"
                : stats.pct >= 50
                  ? "text-amber-500 transition-all dark:text-amber-400"
                  : "text-emerald-600 transition-all dark:text-emerald-400"
            }
          />
        </svg>
        <span className="text-xs font-medium">{stats.pct.toFixed(1)}%</span>
      </HoverCardTrigger>

      <HoverCardContent side="bottom" align="end" className="w-80">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="text-sm font-medium">Context Window</span>
              <span className="text-xs text-muted-foreground">
                {selectedModel?.label ?? "Active model"}
              </span>
            </div>
            <span className="text-xs font-medium tabular-nums">
              {formatCompactNumber(stats.totalUsed)} /{" "}
              {formatCompactNumber(stats.capacity)} tok
            </span>
          </div>

          <Progress
            value={stats.pct}
            aria-label="Context used"
            className="**:data-[slot=progress-indicator]:bg-emerald-600 dark:**:data-[slot=progress-indicator]:bg-emerald-400"
          />

          <Separator />

          <div className="flex flex-col gap-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">
                {stats.isActual ? "Reported context tokens" : "Estimated context"}
              </span>
              <span className="font-mono tabular-nums">
                {stats.totalUsed.toLocaleString()}
              </span>
            </div>
            {stats.realTotalTokens > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Cumulative API tokens</span>
                <span className="font-mono tabular-nums">
                  {stats.realTotalTokens.toLocaleString()}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Prompt &amp; Semantic Layer</span>
              <span className="font-mono tabular-nums">
                {stats.promptTokens.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Reasoning &amp; Plans</span>
              <span className="font-mono tabular-nums">
                {stats.traceTokens.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">SQL &amp; Subagent Outputs</span>
              <span className="font-mono tabular-nums">
                {stats.toolTokens.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Assistant Answers</span>
              <span className="font-mono tabular-nums">
                {stats.answerTokens.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}
