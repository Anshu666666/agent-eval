"use client"

import * as React from "react"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Spinner } from "@/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { ModelSelector } from "@/components/ai-elements/model-selector"
import type { EffortLevel, FreeModel } from "@/lib/types"
import { ArrowUpIcon, SquareIcon } from "lucide-react"

interface PromptInputProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onStop?: () => void
  isStreaming: boolean
  disabled?: boolean
  placeholder?: string
  models: FreeModel[]
  selectedModelId: string
  onModelChange: (modelId: string) => void
  effort: EffortLevel
  onEffortChange: (effort: EffortLevel) => void
}

export function PromptInput({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming,
  disabled = false,
  placeholder = "Ask an analytical question about Olist e-commerce orders, revenue, sellers, or reviews…",
  models,
  selectedModelId,
  onModelChange,
  effort,
  onEffortChange,
}: PromptInputProps) {
  const canSubmit = !disabled && !isStreaming && value.trim().length > 0

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      if (canSubmit) {
        onSubmit()
      }
    }
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (canSubmit) {
      onSubmit()
    }
  }

  return (
    <form onSubmit={handleFormSubmit} className="w-full min-w-0">
      <InputGroup className="rounded-xl bg-background shadow-xs">
        <InputGroupTextarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={2}
          disabled={disabled}
          aria-label="Analytical query prompt"
          className="min-h-14 px-3 pt-2.5 text-sm leading-relaxed"
        />

        <InputGroupAddon
          align="block-end"
          className="justify-between gap-2 pt-1.5"
        >
          <div className="flex min-w-0 items-center gap-1">
            <ModelSelector
              models={models}
              selectedModelId={selectedModelId}
              onModelChange={onModelChange}
              effort={effort}
              onEffortChange={onEffortChange}
              disabled={disabled || isStreaming}
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
              <KbdGroup>
                <Kbd>Enter</Kbd>
              </KbdGroup>
              <span>to send</span>
            </span>

            {isStreaming ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <InputGroupButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={onStop}
                      aria-label="Stop running agent"
                    />
                  }
                >
                  <Spinner data-icon="inline-start" />
                  <SquareIcon data-icon="inline-end" />
                </TooltipTrigger>
                <TooltipContent>Stop current run</TooltipContent>
              </Tooltip>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <InputGroupButton
                      type="submit"
                      size="icon-sm"
                      variant="default"
                      disabled={!canSubmit}
                      aria-label="Send prompt"
                    />
                  }
                >
                  <ArrowUpIcon />
                </TooltipTrigger>
                <TooltipContent>Send prompt (Enter)</TooltipContent>
              </Tooltip>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
