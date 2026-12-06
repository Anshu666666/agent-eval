"use client"

import { Button } from "@/components/ui/button"
import { SparklesIcon } from "lucide-react"

export interface SuggestedPromptItem {
  label: string
  prompt: string
  tag?: string
}

interface SuggestionBarProps {
  suggestions: SuggestedPromptItem[]
  onSelect: (prompt: string) => void
  disabled?: boolean
}

export function SuggestionBar({
  suggestions,
  onSelect,
  disabled = false,
}: SuggestionBarProps) {
  if (suggestions.length === 0) return null

  return (
    <div
      data-slot="suggestion-bar"
      className="flex w-full min-w-0 scroll-fade-x scrollbar-none items-center gap-2 overflow-x-auto overscroll-x-contain py-1"
      role="region"
      aria-label="Suggested analytics prompts"
    >
      {suggestions.map((item) => (
        <Button
          key={item.label}
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect(item.prompt)}
          className="shrink-0 rounded-full bg-background/80"
        >
          <SparklesIcon
            data-icon="inline-start"
            className="text-amber-500 dark:text-amber-400"
          />
          <span>{item.label}</span>
          {item.tag && (
            <span className="hidden text-[10px] text-muted-foreground sm:inline">
              ({item.tag})
            </span>
          )}
        </Button>
      ))}
    </div>
  )
}
