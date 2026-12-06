"use client"

import * as React from "react"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ChevronDownIcon } from "lucide-react"

interface TruncatedTextDropdownProps {
  text: string
  maxChars?: number
  label?: string
  className?: string
}

export function TruncatedTextDropdown({
  text,
  maxChars = 140,
  label = "full text",
  className = "text-xs leading-relaxed text-muted-foreground",
}: TruncatedTextDropdownProps) {
  const [open, setOpen] = React.useState(false)
  const trimmed = text.trim()
  if (!trimmed) return null

  if (trimmed.length <= maxChars) {
    return <p className={className}>{trimmed}</p>
  }

  const preview = `${trimmed.slice(0, maxChars).trimEnd()}…`

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="w-full min-w-0">
      <div className="flex flex-col gap-1.5">
        {!open && <p className={className}>{preview}</p>}
        <CollapsibleTrigger className="inline-flex w-fit cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-600 transition-colors hover:bg-muted hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300">
          <span>{open ? `Hide ${label}` : `Show ${label}`}</span>
          <ChevronDownIcon
            className={`size-3 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <p className={`${className} whitespace-pre-wrap break-words`}>
            {trimmed}
          </p>
        </CollapsibleContent>
      </div>
    </Collapsible>
  )
}
