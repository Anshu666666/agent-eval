"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire"
import { HelpCircleIcon } from "lucide-react"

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

  const effectiveAnswer = customText.trim() || selectedChoice.trim()

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!effectiveAnswer) {
      setErrorMessage("Select an option or enter clarification details.")
      return
    }
    setErrorMessage("")
    onSubmit(effectiveAnswer)
  }

  return (
    <Card size="sm" className="w-full max-w-2xl border-amber-500/40 bg-amber-500/5">
      <CardHeader className="border-b border-amber-500/20">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HelpCircleIcon className="size-4 text-amber-600 dark:text-amber-400" />
            <CardTitle>Clarification Required</CardTitle>
          </div>
          <Badge
            variant="outline"
            className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          >
            Agent paused · Waiting for input
          </Badge>
        </div>
        <CardDescription>
          Ambiguous scope detected. Choose a definition to resume SQL execution.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <Questionnaire shortcuts="numbers" onSubmit={handleSubmit}>
          <QuestionnaireItem name="clarification_choice" invalid={Boolean(errorMessage)}>
            <QuestionnaireTitle>{question}</QuestionnaireTitle>
            <QuestionnaireDescription>
              Pick one preset option or type your exact business rule below.
            </QuestionnaireDescription>

            {options.length > 0 && (
              <QuestionnaireChoices>
                {options.map((opt) => (
                  <QuestionnaireChoice
                    key={opt}
                    value={opt}
                    checked={selectedChoice === opt && !customText.trim()}
                    disabled={disabled}
                    onChange={() => {
                      setSelectedChoice(opt)
                      setCustomText("")
                      setErrorMessage("")
                    }}
                  >
                    {opt}
                  </QuestionnaireChoice>
                ))}
              </QuestionnaireChoices>
            )}

            <QuestionnaireInput
              placeholder="Or type a custom time window, metric, or filter…"
              value={customText}
              disabled={disabled}
              onChange={(e) => {
                setCustomText(e.target.value)
                if (e.target.value.trim()) {
                  setSelectedChoice("")
                  setErrorMessage("")
                }
              }}
            />

            {errorMessage && <QuestionnaireError>{errorMessage}</QuestionnaireError>}
          </QuestionnaireItem>

          <QuestionnaireActions>
            <QuestionnaireSubmit disabled={disabled || !effectiveAnswer}>
              Resume analysis
            </QuestionnaireSubmit>
          </QuestionnaireActions>
        </Questionnaire>
      </CardContent>
    </Card>
  )
}
