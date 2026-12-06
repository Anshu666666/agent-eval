"use client"

import { Badge } from "@/components/ui/badge"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import type {
  AblationFlags,
  ThreadSummary,
  TraceSummary,
} from "@/lib/types"
import {
  BotIcon,
  ChevronDownIcon,
  DatabaseIcon,
  FlaskConicalIcon,
  HistoryIcon,
  MessageSquareIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
} from "lucide-react"

export type WorkspaceTab = "chat" | "data" | "traces" | "evals"

interface AppSidebarProps {
  activeTab: WorkspaceTab
  onSelectTab: (tab: WorkspaceTab) => void
  onNewChat: () => void
  onRefreshHistory?: () => void
  flags: AblationFlags
  onToggleFlag: (key: keyof AblationFlags) => void
  threads: ThreadSummary[]
  traces: TraceSummary[]
  activeThreadId?: string
  activeTraceId?: string
  onLoadThread: (thread: ThreadSummary) => void
  onLoadTrace: (trace: TraceSummary) => void
  isLoadingHistory: boolean
  isStreaming?: boolean
}

export function AppSidebar({
  activeTab,
  onSelectTab,
  onNewChat,
  onRefreshHistory,
  flags,
  onToggleFlag,
  threads,
  traces,
  activeThreadId,
  activeTraceId,
  onLoadThread,
  onLoadTrace,
  isLoadingHistory,
  isStreaming = false,
}: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="gap-2 border-b border-sidebar-border/60 py-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="Olist Analytics Agent (agent-v1)"
              onClick={() => onSelectTab("chat")}
            >
              <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs dark:bg-blue-500">
                <BotIcon className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-xs leading-tight">
                <span className="truncate font-semibold">Olist Analytics</span>
                <span className="truncate font-mono text-[10px] text-muted-foreground">
                  agent-v1 • DeepAgents
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              variant="outline"
              size="sm"
              tooltip="New Conversation"
              disabled={isStreaming}
              onClick={() => {
                onNewChat()
                onSelectTab("chat")
              }}
              className="mt-1"
            >
              <PlusIcon className="text-blue-600 dark:text-blue-400" />
              <span className="text-xs">New Conversation</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {/* Workspace Navigation */}
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === "chat"}
                  tooltip="Chat & Live Trace"
                  onClick={() => onSelectTab("chat")}
                >
                  <SparklesIcon className="text-amber-500 dark:text-amber-400" />
                  <span className="text-xs">Chat &amp; Live Trace</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === "data"}
                  tooltip="Data Explorer (9 Tables)"
                  onClick={() => onSelectTab("data")}
                >
                  <DatabaseIcon className="text-sky-600 dark:text-sky-400" />
                  <span className="text-xs">Data Explorer</span>
                </SidebarMenuButton>
                <SidebarMenuBadge className="bg-sky-500/15 font-mono text-sky-700 dark:text-sky-300">
                  9
                </SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === "traces"}
                  tooltip="Past Traces & Saved Conversations"
                  onClick={() => onSelectTab("traces")}
                >
                  <HistoryIcon className="text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs">Past Traces</span>
                </SidebarMenuButton>
                <SidebarMenuBadge className="bg-emerald-500/15 font-mono text-emerald-700 dark:text-emerald-300">
                  {traces.length}
                </SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === "evals"}
                  tooltip="Evals & Test Results"
                  onClick={() => onSelectTab("evals")}
                >
                  <FlaskConicalIcon className="text-teal-600 dark:text-teal-400" />
                  <span className="text-xs">Evals &amp; Tests</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="group-data-[collapsible=icon]:hidden" />

        {/* Collapsible Ablation Settings (collapsed by default) */}
        <Collapsible className="group/collapsible group-data-[collapsible=icon]:hidden">
          <SidebarGroup>
            <SidebarGroupLabel
              render={
                <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between" />
              }
            >
              <span className="flex items-center gap-1.5">
                <SlidersHorizontalIcon className="size-3.5 text-blue-600 dark:text-blue-400" />
                <span>Ablation Toggles</span>
              </span>
              <ChevronDownIcon className="size-3.5 transition-transform group-data-open/collapsible:rotate-180" />
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent className="flex flex-col gap-2 px-2 pt-1 text-xs">
                {(
                  [
                    ["enable_critic", "Critic Subagent"],
                    ["enable_semantic_layer", "Semantic Layer (YAML)"],
                  ] as const
                ).map(([key, label]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between py-0.5"
                  >
                    <label
                      htmlFor={`ablation-${key}`}
                      className="cursor-pointer text-sidebar-foreground/90"
                    >
                      {label}
                    </label>
                    <Switch
                      id={`ablation-${key}`}
                      size="sm"
                      checked={flags[key]}
                      onCheckedChange={() => onToggleFlag(key)}
                      disabled={isStreaming}
                    />
                  </div>
                ))}
                <p className="text-[10px] leading-snug text-muted-foreground">
                  Clarification &amp; SQLite memory stay always active.
                </p>
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>

        <SidebarSeparator className="group-data-[collapsible=icon]:hidden" />

        {/* Saved Conversations (collapsed by default) */}
        <Collapsible className="group/collapsible group-data-[collapsible=icon]:hidden">
          <SidebarGroup>
            <SidebarGroupLabel
              render={
                <CollapsibleTrigger className="flex cursor-pointer items-center gap-1.5 pr-6" />
              }
            >
              <MessageSquareIcon className="size-3.5 text-blue-600 dark:text-blue-400" />
              <span>Conversations ({threads.length})</span>
              <ChevronDownIcon className="ml-auto size-3.5 transition-transform group-data-open/collapsible:rotate-180" />
            </SidebarGroupLabel>
            {onRefreshHistory && (
              <SidebarGroupAction
                title="Refresh Conversations & Traces"
                onClick={onRefreshHistory}
              >
                <RefreshCwIcon className="size-3" />
              </SidebarGroupAction>
            )}
            <CollapsibleContent>
              <SidebarGroupContent className="max-h-48 overflow-y-auto">
                {isLoadingHistory ? (
                  <div className="flex flex-col gap-2 px-2 py-1">
                    <Skeleton className="h-7 w-full" />
                    <Skeleton className="h-7 w-full" />
                  </div>
                ) : threads.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-muted-foreground">
                    Threads persist to SQLite after your first query.
                  </p>
                ) : (
                  <SidebarMenu>
                    {threads.map((th) => (
                      <SidebarMenuItem key={th.thread_id}>
                        <SidebarMenuButton
                          size="sm"
                          isActive={activeThreadId === th.thread_id}
                          onClick={() => {
                            onLoadThread(th)
                            onSelectTab("chat")
                          }}
                          className="h-auto items-start py-1.5"
                        >
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5 pr-6">
                            <span className="truncate text-xs">{th.title}</span>
                            <span className="truncate font-mono text-[10px] text-muted-foreground">
                              {th.thread_id}
                            </span>
                          </div>
                        </SidebarMenuButton>
                        <SidebarMenuBadge className="font-mono text-[10px]">
                          {th.run_ids.length}
                        </SidebarMenuBadge>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                )}
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>

        {/* Saved Traces */}
        <Collapsible className="group/collapsible group-data-[collapsible=icon]:hidden">
          <SidebarGroup>
            <SidebarGroupLabel
              render={
                <CollapsibleTrigger className="flex cursor-pointer items-center gap-1.5 pr-6" />
              }
            >
              <HistoryIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Traces ({traces.length})</span>
              <ChevronDownIcon className="ml-auto size-3.5 transition-transform group-data-open/collapsible:rotate-180" />
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent className="max-h-48 overflow-y-auto">
                {traces.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-muted-foreground">
                    No saved traces yet.
                  </p>
                ) : (
                  <SidebarMenu>
                    {traces.map((t) => (
                      <SidebarMenuItem key={t.run_id}>
                        <SidebarMenuButton
                          size="sm"
                          isActive={activeTraceId === t.run_id}
                          onClick={() => {
                            onLoadTrace(t)
                            onSelectTab("chat")
                          }}
                          className="h-auto py-1.5"
                        >
                          <PlayIcon className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="truncate text-xs">
                              {t.question || "Recorded run"}
                            </span>
                            <span className="truncate font-mono text-[10px] text-muted-foreground">
                              {t.run_id}
                            </span>
                          </div>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                )}
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/60 py-2 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center justify-between px-2 text-[10px] text-muted-foreground">
          <span>SQLite Memory • CSV VFS</span>
          <Badge variant="outline" className="px-1 py-0 font-mono text-[9px]">
            Ctrl+B
          </Badge>
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}
