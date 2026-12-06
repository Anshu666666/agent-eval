"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CornerDownLeftIcon, HelpCircleIcon } from "lucide-react"

interface ClarificationQuestionnaireProps {
  question: string
  options?: string[]
  onSubmit: (answer: string) => void
  disabled?: boolean
}

export function ClarificationQuestionnaire({
  question,
  options = [],
  onSubmit,
  disabled = false,
}: ClarificationQuestionnaireProps) {
  const [selectedChoice, setSelectedChoice] = React.useState("")
  const [customText, setCustomText] = React.useState("")
  const [errorMessage, setErrorMessage] = React.useState("")
  const customInputRef = React.useRef<HTMLInputElement>(null)

  const effectiveAnswer = customText.trim() || selectedChoice.trim()

  React.useEffect(() => {
    if (disabled || options.length === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }
      const num = Number(e.key)
      if (!Number.isInteger(num) || num < 1) return
      if (num <= options.length) {
        e.preventDefault()
        setSelectedChoice(options[num - 1])
        setCustomText("")
        setErrorMessage("")
      } else if (num === options.length + 1) {
        e.preventDefault()
        customInputRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [disabled, options])

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!effectiveAnswer) {
      setErrorMessage("Select an option or enter a custom answer.")
      return
    }
    setErrorMessage("")
    onSubmit(effectiveAnswer)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full max-w-md flex-col gap-2 rounded-xl border border-amber-500/35 bg-card/95 p-3 shadow-xs"
    >
      {/* Compact Question Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <HelpCircleIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-xs leading-snug font-medium text-foreground">
            {question}
          </p>
        </div>
        <Badge
          variant="outline"
          className="h-4 shrink-0 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-300"
        >
          Paused
        </Badge>
      </div>

      {/* Compact Borderless Options */}
      <div className="flex flex-col gap-0.5">
        {options.map((opt, idx) => {
          const isSelected = selectedChoice === opt && !customText.trim()
          return (
            <button
              key={opt}
              type="button"
              disabled={disabled}
              onClick={() => {
                setSelectedChoice(opt)
                setCustomText("")
                setErrorMessage("")
              }}
              className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                isSelected
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <span
                className={`inline-flex size-4.5 shrink-0 items-center justify-center rounded font-mono text-[10px] ${
                  isSelected
                    ? "bg-blue-600 text-white dark:bg-blue-500"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {idx + 1}
              </span>
              <span className="truncate">{opt}</span>
            </button>
          )
        })}

        {/* Inline Custom Answer + Blue Submit Button */}
        <div className="mt-0.5 flex items-center gap-2 rounded-md px-2 py-1 focus-within:bg-muted/50">
          <span className="inline-flex size-4.5 shrink-0 items-center justify-center rounded bg-muted font-mono text-[10px] text-muted-foreground">
            {options.length + 1}
          </span>
          <input
            ref={customInputRef}
            type="text"
            value={customText}
            disabled={disabled}
            placeholder="Other (write your answer)…"
            onChange={(e) => {
              setCustomText(e.target.value)
              if (e.target.value.trim()) {
                setSelectedChoice("")
                setErrorMessage("")
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
          />
          <Button
            type="submit"
            size="xs"
            disabled={disabled || !effectiveAnswer}
            className="h-6 shrink-0 bg-blue-600 px-2.5 text-xs text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            <span>Submit</span>
            <CornerDownLeftIcon data-icon="inline-end" className="size-3" />
          </Button>
        </div>
      </div>

      {errorMessage && (
        <p className="px-2 text-[11px] text-destructive">{errorMessage}</p>
      )}
    </form>
  )
}
