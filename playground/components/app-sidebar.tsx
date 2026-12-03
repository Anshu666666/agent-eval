"use client";

import { useEffect, useState } from "react";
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
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import type { AblationFlags } from "@/lib/types";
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
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface TraceSummary {
  run_id: string;
  question: string;
  model: string;
  timestamp: string;
  flags: Record<string, boolean>;
}

interface ThreadSummary {
  thread_id: string;
  title: string;
  model: string;
  run_ids: string[];
  status: string;
  updated_at: string;
}

export function AppSidebar({
  activeTab,
  onTabChange,
  onNewThread,
  onReplay,
  onResumeThread,
  activeThreadId,
  flags,
  onToggleFlag,
  isStreaming,
}: {
  activeTab: string;
  onTabChange: (tab: string) => void;
  onNewThread: () => void;
  onReplay: (runId: string) => void;
  onResumeThread: (threadId: string) => void;
  activeThreadId?: string;
  flags: AblationFlags;
  onToggleFlag: (key: keyof AblationFlags) => void;
  isStreaming: boolean;
}) {
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = async () => {
    setErrorMsg(null);
    const [tRes, cRes] = await Promise.all([
      fetch(`${API_BASE}/api/traces`),
      fetch(`${API_BASE}/api/threads`),
    ]);
    if (!tRes.ok) {
      throw new Error(`Failed to fetch /api/traces (${tRes.status})`);
    }
    if (!cRes.ok) {
      throw new Error(`Failed to fetch /api/threads (${cRes.status})`);
    }
    const [tData, cData] = await Promise.all([tRes.json(), cRes.json()]);
    setTraces(tData.traces);
    setThreads(cData.threads);
  };

  useEffect(() => {
    loadAll().catch((err) => setErrorMsg(String(err?.message || err)));
  }, [activeThreadId, isStreaming]);

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader className="gap-2 border-b border-sidebar-border/60 py-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="Olist Analytics Agent (agent-v1)"
              onClick={() => onTabChange("chat")}
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <BotIcon className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-xs leading-tight">
                <span className="truncate font-semibold">Olist Analytics</span>
                <span className="truncate text-[10px] text-muted-foreground font-mono">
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
                onNewThread();
                onTabChange("chat");
              }}
              className="mt-1"
            >
              <PlusIcon className="size-3.5 text-primary" />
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
                  onClick={() => onTabChange("chat")}
                >
                  <SparklesIcon />
                  <span className="text-xs">Chat & Live Trace</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === "data"}
                  tooltip="Data Explorer (9 Tables)"
                  onClick={() => onTabChange("data")}
                >
                  <DatabaseIcon />
                  <span className="text-xs">Data Explorer</span>
                </SidebarMenuButton>
                <SidebarMenuBadge>9</SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={activeTab === "evals"}
                  tooltip="Evals & Test Results"
                  onClick={() => onTabChange("evals")}
                >
                  <FlaskConicalIcon />
                  <span className="text-xs">Evals & Tests</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="group-data-[collapsible=icon]:hidden" />

        {/* Collapsible Ablation Settings (hidden in icon-only mode) */}
        <Collapsible defaultOpen className="group/collapsible group-data-[collapsible=icon]:hidden">
          <SidebarGroup>
            <SidebarGroupLabel
              render={
                <CollapsibleTrigger className="w-full flex items-center justify-between cursor-pointer" />
              }
            >
              <span className="flex items-center gap-1.5">
                <SlidersHorizontalIcon className="size-3.5 text-primary" />
                <span>Ablation Toggles</span>
              </span>
              <ChevronDownIcon className="size-3.5 transition-transform group-data-open/collapsible:rotate-180" />
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent className="px-2 pt-1 space-y-2 text-xs">
                {(
                  [
                    ["enable_critic", "Critic Subagent"],
                    ["enable_semantic_layer", "Semantic Layer (YAML)"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between py-0.5">
                    <span className="text-sidebar-foreground/90">{label}</span>
                    <Switch
                      checked={flags[key]}
                      onCheckedChange={() => onToggleFlag(key)}
                      disabled={isStreaming}
                    />
                  </div>
                ))}
                <p className="text-[10px] text-muted-foreground leading-snug">
                  Clarification & SQLite memory stay always active.
                </p>
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>

        <SidebarSeparator className="group-data-[collapsible=icon]:hidden" />

        {/* Saved Conversations */}
        <Collapsible defaultOpen className="group/collapsible group-data-[collapsible=icon]:hidden">
          <SidebarGroup>
            <SidebarGroupLabel
              render={
                <CollapsibleTrigger className="flex items-center gap-1.5 cursor-pointer pr-6" />
              }
            >
              <MessageSquareIcon className="size-3.5 text-primary" />
              <span>Conversations ({threads.length})</span>
              <ChevronDownIcon className="ml-auto size-3.5 transition-transform group-data-open/collapsible:rotate-180" />
            </SidebarGroupLabel>
            <SidebarGroupAction
              title="Refresh Conversations & Traces"
              onClick={() =>
                loadAll().catch((err) => setErrorMsg(String(err?.message || err)))
              }
            >
              <RefreshCwIcon className="size-3" />
            </SidebarGroupAction>
            <CollapsibleContent>
              <SidebarGroupContent className="max-h-48 overflow-y-auto">
                {errorMsg && (
                  <div className="mx-2 my-1 rounded border border-destructive/40 bg-destructive/10 p-1.5 text-[10px] text-destructive font-mono">
                    {errorMsg}
                  </div>
                )}
                <SidebarMenu>
                  {threads.length === 0 ? (
                    <p className="px-2 py-1 text-[11px] text-muted-foreground">
                      Threads persist to SQLite after your first query.
                    </p>
                  ) : (
                    threads.map((th) => (
                      <SidebarMenuItem key={th.thread_id}>
                        <SidebarMenuButton
                          size="sm"
                          isActive={activeThreadId === th.thread_id}
                          onClick={() => {
                            onResumeThread(th.thread_id);
                            onTabChange("chat");
                          }}
                          className="h-auto py-1.5 items-start"
                        >
                          <div className="flex flex-col gap-0.5 min-w-0 flex-1 pr-6">
                            <span className="text-xs truncate">{th.title}</span>
                            <span className="font-mono text-[10px] text-muted-foreground truncate">
                              {th.thread_id}
                            </span>
                          </div>
                        </SidebarMenuButton>
                        <SidebarMenuBadge className="text-[10px] font-mono">
                          {th.run_ids.length}
                        </SidebarMenuBadge>
                      </SidebarMenuItem>
                    ))
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>

        {/* Saved Traces */}
        <Collapsible className="group/collapsible group-data-[collapsible=icon]:hidden">
          <SidebarGroup>
            <SidebarGroupLabel
              render={
                <CollapsibleTrigger className="flex items-center gap-1.5 cursor-pointer pr-6" />
              }
            >
              <HistoryIcon className="size-3.5 text-primary" />
              <span>Traces ({traces.length})</span>
              <ChevronDownIcon className="ml-auto size-3.5 transition-transform group-data-open/collapsible:rotate-180" />
            </SidebarGroupLabel>
            <CollapsibleContent>
              <SidebarGroupContent className="max-h-48 overflow-y-auto">
                <SidebarMenu>
                  {traces.length === 0 ? (
                    <p className="px-2 py-1 text-[11px] text-muted-foreground">
                      No saved traces yet.
                    </p>
                  ) : (
                    traces.map((t) => (
                      <SidebarMenuItem key={t.run_id}>
                        <SidebarMenuButton
                          size="sm"
                          onClick={() => {
                            onReplay(t.run_id);
                            onTabChange("chat");
                          }}
                          className="h-auto py-1.5"
                        >
                          <PlayIcon className="size-3 text-primary shrink-0" />
                          <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                            <span className="text-xs truncate">
                              {t.question || "Recorded run"}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground truncate">
                              {t.run_id}
                            </span>
                          </div>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </CollapsibleContent>
          </SidebarGroup>
        </Collapsible>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/60 py-2 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center justify-between px-2 text-[10px] text-muted-foreground">
          <span>SQLite Memory • CSV VFS</span>
          <Badge variant="outline" className="font-mono text-[9px] px-1 py-0">
            Ctrl+B
          </Badge>
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
