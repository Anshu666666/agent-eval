"use client"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { InputGroupButton } from "@/components/ui/input-group"
import type { EffortLevel, FreeModel } from "@/lib/types"
import { CheckIcon, ChevronDownIcon, CpuIcon, GaugeIcon } from "lucide-react"

interface ModelSelectorProps {
  models: FreeModel[]
  selectedModelId: string
  onModelChange: (modelId: string) => void
  effort: EffortLevel
  onEffortChange: (effort: EffortLevel) => void
  disabled?: boolean
}

const EFFORT_OPTIONS: {
  value: EffortLevel
  label: string
  description: string
}[] = [
  {
    value: "fast",
    label: "Fast",
    description: "Minimal reasoning hops, single SQL pass",
  },
  {
    value: "balanced",
    label: "Balanced",
    description: "Default planner, schema check & critic audit",
  },
  {
    value: "thorough",
    label: "Thorough",
    description: "Deep multi-subagent verification & chart checks",
  },
]

export function ModelSelector({
  models,
  selectedModelId,
  onModelChange,
  effort,
  onEffortChange,
  disabled = false,
}: ModelSelectorProps) {
  const activeModel =
    models.find((m) => m.id === selectedModelId) ?? models[0]
  const activeEffort =
    EFFORT_OPTIONS.find((opt) => opt.value === effort) ?? EFFORT_OPTIONS[1]

  return (
    <div className="flex min-w-0 items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <InputGroupButton
              size="xs"
              variant="ghost"
              className="max-w-44 truncate text-muted-foreground hover:text-foreground sm:max-w-56"
            />
          }
        >
          <CpuIcon data-icon="inline-start" />
          <span className="truncate">{activeModel?.label ?? "Select model"}</span>
          <ChevronDownIcon data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Agent Reasoning Model</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={selectedModelId}
              onValueChange={(value) => {
                if (value) onModelChange(value)
              }}
            >
              {models.map((model) => (
                <DropdownMenuRadioItem
                  key={model.id}
                  value={model.id}
                  closeOnClick
                  className="items-start py-1.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{model.label}</span>
                      {model.id === selectedModelId && (
                        <CheckIcon className="size-3.5 shrink-0 text-primary" />
                      )}
                    </div>
                    <span className="truncate text-xs text-muted-foreground">
                      {model.provider}
                      {model.context_length
                        ? ` · ${Math.round(model.context_length / 1000)}k ctx`
                        : ""}
                    </span>
                  </div>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <InputGroupButton
              size="xs"
              variant="ghost"
              className="text-muted-foreground hover:text-foreground"
            />
          }
        >
          <GaugeIcon data-icon="inline-start" />
          <span>{activeEffort.label}</span>
          <ChevronDownIcon data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Reasoning Effort</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={effort}
              onValueChange={(value) => {
                if (
                  value === "fast" ||
                  value === "balanced" ||
                  value === "thorough"
                ) {
                  onEffortChange(value)
                }
              }}
            >
              {EFFORT_OPTIONS.map((option) => (
                <DropdownMenuRadioItem
                  key={option.value}
                  value={option.value}
                  closeOnClick
                  className="items-start py-1.5"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {option.description}
                    </span>
                  </div>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
