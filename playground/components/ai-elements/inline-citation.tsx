"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { DatabaseIcon, ExternalLinkIcon, FileCode2Icon } from "lucide-react"

export interface CitationItem {
  id: string
  label: string
  title: string
  sourceType: "table" | "metric" | "sql" | "artifact"
  sourceName: string
  quote: string
  detail?: string
}

interface InlineCitationProps {
  citation: CitationItem
  onInspectSource?: (citation: CitationItem) => void
}

export function InlineCitation({
  citation,
  onInspectSource,
}: InlineCitationProps) {
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={
          <Button
            type="button"
            variant="secondary"
            size="xs"
            className="mx-0.5 inline-flex h-5 rounded-full border border-sky-500/30 bg-sky-500/10 px-1.5 align-baseline font-mono text-[11px] text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
          />
        }
      >
        {citation.label}
      </HoverCardTrigger>
      <HoverCardContent side="top" align="start" className="w-80">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-300">
              {citation.sourceType === "metric" ? (
                <FileCode2Icon className="size-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
              ) : (
                <DatabaseIcon className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              )}
              <span className="font-mono">{citation.sourceName}</span>
            </div>
            <Badge
              variant="outline"
              className="border-sky-500/30 bg-sky-500/10 text-[10px] text-sky-700 capitalize dark:text-sky-300"
            >
              {citation.sourceType}
            </Badge>
          </div>

          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium leading-snug text-foreground">
              {citation.title}
            </p>
            <blockquote className="border-l-2 pl-2.5 text-xs leading-relaxed text-muted-foreground">
              {citation.quote}
            </blockquote>
            {citation.detail && (
              <p className="font-mono text-[11px] text-muted-foreground/80">
                {citation.detail}
              </p>
            )}
          </div>

          {onInspectSource && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => onInspectSource(citation)}
              className="w-fit"
            >
              <ExternalLinkIcon data-icon="inline-start" />
              <span>Inspect in Data / Traces</span>
            </Button>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}
