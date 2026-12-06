"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import { LaptopIcon, MoonIcon, SunIcon } from "lucide-react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

const emptySubscribe = () => () => {}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  const current = mounted && theme ? theme : "system"

  return (
    <ToggleGroup
      aria-label="Color theme"
      variant="outline"
      size="sm"
      spacing={0}
      value={[current]}
      onValueChange={(values) => {
        const next = values[0]
        if (next) setTheme(next)
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={<ToggleGroupItem value="light" aria-label="Light theme" />}
        >
          <SunIcon />
        </TooltipTrigger>
        <TooltipContent>Light</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={<ToggleGroupItem value="dark" aria-label="Dark theme" />}
        >
          <MoonIcon />
        </TooltipTrigger>
        <TooltipContent>Dark</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={<ToggleGroupItem value="system" aria-label="System theme" />}
        >
          <LaptopIcon />
        </TooltipTrigger>
        <TooltipContent>System</TooltipContent>
      </Tooltip>
    </ToggleGroup>
  )
}
