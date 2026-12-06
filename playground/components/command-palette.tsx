"use client"

import * as React from "react"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import type { WorkspaceTab } from "@/components/app-sidebar"
import type { TableMeta, ThreadSummary } from "@/lib/types"
import { SUGGESTED_PROMPTS } from "@/lib/showcase-data"
import {
  DatabaseIcon,
  FlaskConicalIcon,
  HistoryIcon,
  MessagesSquareIcon,
  SparklesIcon,
  SunMoonIcon,
} from "lucide-react"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectTab: (tab: WorkspaceTab) => void
  onSelectPrompt: (prompt: string) => void
  onSelectTable: (tableName: string) => void
  onLoadThread: (thread: ThreadSummary) => void
  onToggleTheme: () => void
  tables: TableMeta[]
  threads: ThreadSummary[]
}

export function CommandPalette({
  open,
  onOpenChange,
  onSelectTab,
  onSelectPrompt,
  onSelectTable,
  onLoadThread,
  onToggleTheme,
  tables,
  threads,
}: CommandPaletteProps) {
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [open, onOpenChange])

  const closeAfter = (fn: () => void) => {
    fn()
    onOpenChange(false)
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command Palette"
      description="Navigate views, datasets, suggested prompts, and replay threads"
    >
      <Command>
        <CommandInput placeholder="Search tables, prompts, threads, or views…" />
        <CommandList>
          <CommandEmpty>No matching commands found.</CommandEmpty>

          <CommandGroup heading="Workspace Views">
            <CommandItem onSelect={() => closeAfter(() => onSelectTab("chat"))}>
              <MessagesSquareIcon className="text-blue-600 dark:text-blue-400" />
              <span>Chat &amp; Live Trace</span>
              <CommandShortcut>1</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => closeAfter(() => onSelectTab("data"))}>
              <DatabaseIcon className="text-sky-500" />
              <span>Data Explorer</span>
              <CommandShortcut>2</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => closeAfter(() => onSelectTab("traces"))}>
              <HistoryIcon className="text-emerald-500" />
              <span>Past Traces</span>
              <CommandShortcut>3</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => closeAfter(() => onSelectTab("evals"))}>
              <FlaskConicalIcon className="text-teal-500" />
              <span>Evals &amp; Tests</span>
              <CommandShortcut>4</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => closeAfter(onToggleTheme)}>
              <SunMoonIcon className="text-amber-500" />
              <span>Toggle Light / Dark Theme</span>
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />

          <CommandGroup heading="Suggested Prompts">
            {SUGGESTED_PROMPTS.map((item) => (
              <CommandItem
                key={item.label}
                onSelect={() =>
                  closeAfter(() => {
                    onSelectTab("chat")
                    onSelectPrompt(item.prompt)
                  })
                }
              >
                <SparklesIcon className="text-amber-500" />
                <span>{item.label}</span>
                <CommandShortcut>{item.tag}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>

          {tables.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Olist DuckDB Tables">
                {tables.map((t) => (
                  <CommandItem
                    key={t.name}
                    onSelect={() =>
                      closeAfter(() => {
                        onSelectTable(t.name)
                        onSelectTab("data")
                      })
                    }
                  >
                    <DatabaseIcon className="text-sky-500" />
                    <span className="font-mono">{t.name}</span>
                    <CommandShortcut>
                      {t.row_count.toLocaleString()} rows
                    </CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}

          {threads.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Saved Threads">
                {threads.map((th) => (
                  <CommandItem
                    key={th.thread_id}
                    onSelect={() =>
                      closeAfter(() => {
                        onLoadThread(th)
                        onSelectTab("chat")
                      })
                    }
                  >
                    <HistoryIcon className="text-blue-600 dark:text-blue-400" />
                    <span className="truncate">{th.title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
