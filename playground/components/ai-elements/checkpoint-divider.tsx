"use client"

import { Button } from "@/components/ui/button"
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import { BookmarkCheckIcon, RotateCcwIcon } from "lucide-react"

interface CheckpointDividerProps {
  label: string
  timestamp?: string
  onRestore?: () => void
  disabled?: boolean
}

export function CheckpointDivider({
  label,
  timestamp,
  onRestore,
  disabled = false,
}: CheckpointDividerProps) {
  return (
    <Marker variant="separator" className="my-2">
      <MarkerIcon className="text-blue-600 dark:text-blue-400">
        <BookmarkCheckIcon />
      </MarkerIcon>
      <MarkerContent className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        {timestamp && (
          <span className="font-mono text-[11px] opacity-75">{timestamp}</span>
        )}
        {onRestore && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={disabled}
            onClick={onRestore}
          >
            <RotateCcwIcon data-icon="inline-start" />
            <span>Restore checkpoint</span>
          </Button>
        )}
      </MarkerContent>
    </Marker>
  )
}
