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
import { BookOpenIcon, DatabaseIcon, FileCode2Icon, TableIcon } from "lucide-react"

export interface VerifiedSourceItem {
  id: string
  title: string
  kind: "table" | "metric" | "artifact" | "plot"
  subtitle?: string
  tableName?: string
  artifactFile?: string
}

interface SourcesProps {
  sources: VerifiedSourceItem[]
  onSelectSource?: (source: VerifiedSourceItem) => void
  defaultOpen?: boolean
}

export function Sources({
  sources,
  onSelectSource,
  defaultOpen = false,
}: SourcesProps) {
  const [open, setOpen] = React.useState(defaultOpen)

  if (sources.length === 0) return null

  return (
    <Trace className="w-full">
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <BookOpenIcon className="text-blue-600 dark:text-blue-400" />
            </TraceIcon>
            <TraceTitle>
              Used {sources.length} {sources.length === 1 ? "source" : "sources"}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {sources.map((src) => {
              const Icon =
                src.kind === "metric"
                  ? FileCode2Icon
                  : src.kind === "artifact"
                    ? TableIcon
                    : DatabaseIcon
              const iconColor =
                src.kind === "metric"
                  ? "text-teal-600 dark:text-teal-400"
                  : src.kind === "artifact"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-sky-600 dark:text-sky-400"

              if (onSelectSource) {
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => onSelectSource(src)}
                    className="w-fit text-left"
                  >
                    <TraceLine>
                      <TraceIcon>
                        <Icon className={iconColor} />
                      </TraceIcon>
                      <TraceTitle>{src.title}</TraceTitle>
                      {src.subtitle && (
                        <TraceDescription>{src.subtitle}</TraceDescription>
                      )}
                    </TraceLine>
                  </button>
                )
              }

              return (
                <TraceLine key={src.id}>
                  <TraceIcon>
                    <Icon className={iconColor} />
                  </TraceIcon>
                  <TraceTitle>{src.title}</TraceTitle>
                  {src.subtitle && (
                    <TraceDescription>{src.subtitle}</TraceDescription>
                  )}
                </TraceLine>
              )
            })}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
