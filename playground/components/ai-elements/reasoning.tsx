"use client"

import * as React from "react"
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
import { TruncatedTextDropdown } from "@/components/ai-elements/truncated-text"
import { BrainIcon } from "lucide-react"

interface ReasoningProps {
  text: string
  isRunning?: boolean
  durationMs?: number
  defaultOpen?: boolean
}

export function Reasoning({
  text,
  isRunning = false,
  durationMs,
  defaultOpen = false,
}: ReasoningProps) {
  const [manualOpen, setManualOpen] = React.useState<boolean | null>(null)
  const open = manualOpen ?? defaultOpen

  if (!text.trim()) return null

  const durationLabel =
    typeof durationMs === "number" && durationMs > 0
      ? `${(durationMs / 1000).toFixed(1)}s`
      : undefined

  return (
    <Trace className="w-full">
      <TraceCollapsible open={open} onOpenChange={(next) => setManualOpen(next)}>
        <TraceCollapsibleTrigger>
          <TraceLine status={isRunning ? "running" : undefined}>
            <TraceIcon>
              <BrainIcon className="text-teal-600 dark:text-teal-400" />
            </TraceIcon>
            <TraceTitle>{isRunning ? "Thinking" : "Thought"}</TraceTitle>
            {durationLabel && (
              <TraceDescription>{durationLabel}</TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <TruncatedTextDropdown
            text={text}
            maxChars={140}
            label="full thought"
            className="text-xs leading-relaxed text-muted-foreground"
          />
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
