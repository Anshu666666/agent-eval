"use client";

import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { CodeBlockCopyButton } from "@/components/ui/code-block";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangleIcon,
  BotIcon,
  BrainCircuitIcon,
  CheckCircle2Icon,
  CircleDotIcon,
  DatabaseIcon,
  HelpCircleIcon,
  ListChecksIcon,
  MessageSquareCheckIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import type { RunEvent, SqlResultTable } from "@/lib/types";

const COT_CHAR_LIMIT = 100;

const ACTOR_BADGE_STYLES: Record<string, string> = {
  orchestrator: "border-slate-500/40 bg-slate-500/10 text-slate-300",
  sql_writer: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  critic: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  plotter: "border-purple-500/40 bg-purple-500/10 text-purple-300",
};

function getActorStyle(actorName: string): string {
  const base = actorName.split(" #")[0];
  return (
    ACTOR_BADGE_STYLES[base] ||
    "border-amber-500/40 bg-amber-500/10 text-amber-300"
  );
}

/**
 * Collapses any Chain of Thought entry exceeding COT_CHAR_LIMIT into a clean,
 * borderless dropdown with a single-line preview (no bulky grid boxes).
 */
function CompactTextBlock({
  label,
  text,
  mono = false,
}: {
  label?: string;
  text: string;
  mono?: boolean;
}) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (trimmed.length <= COT_CHAR_LIMIT && !trimmed.includes("\n")) {
    return (
      <div className="text-xs text-muted-foreground leading-relaxed">
        {label && <span className="font-semibold text-foreground/90 mr-1">{label}:</span>}
        <span className={mono ? "font-mono text-[11px]" : ""}>{trimmed}</span>
      </div>
    );
  }

  const singleLine = trimmed.replace(/\s+/g, " ").slice(0, 96);
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine className="text-xs">
          <TraceTitle className="text-muted-foreground">
            {label && (
              <span className="font-semibold text-foreground/90 mr-1">{label}:</span>
            )}
            <span className={mono ? "font-mono text-[11px]" : ""}>
              {singleLine}
              {trimmed.length > 96 ? "…" : ""}
            </span>
          </TraceTitle>
          <TraceDescription className="text-[10px]">
            {trimmed.length} chars
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <pre
          className={`${
            mono ? "font-mono text-[11px]" : "font-sans text-xs"
          } whitespace-pre-wrap text-foreground/85 py-0.5 max-h-60 overflow-auto`}
        >
          {trimmed}
        </pre>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/** Lightweight borderless Stack Trace inside Chain of Thought */
function StackTraceBlock({
  title,
  errorText,
}: {
  title: string;
  errorText: string;
}) {
  const lines = errorText.split("\n").filter((l) => l.trim().length > 0);
  const headline = lines[0] || "Execution Error";

  return (
    <TraceCollapsible>
      <div className="flex items-center justify-between gap-2">
        <TraceCollapsibleTrigger>
          <TraceLine status="error" className="text-xs">
            <TraceIcon>
              <AlertTriangleIcon className="text-destructive" />
            </TraceIcon>
            <TraceTitle className="font-mono text-[11px] text-destructive">
              {title}: {headline}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <CodeBlockCopyButton value={errorText} />
      </div>
      {lines.length > 1 && (
        <TraceCollapsibleContent>
          <pre className="font-mono text-[11px] text-destructive/90 whitespace-pre-wrap py-0.5">
            {errorText}
          </pre>
        </TraceCollapsibleContent>
      )}
    </TraceCollapsible>
  );
}

/** Borderless, 1-line collapsible SQL summary inside Chain of Thought */
function CompactSqlEntry({
  sqlData,
  callerTag,
}: {
  sqlData: SqlResultTable;
  callerTag?: string;
}) {
  const rowsText =
    sqlData.ok && sqlData.columns && sqlData.rows
      ? [
          sqlData.columns.join(" | "),
          ...sqlData.rows
            .slice(0, 50)
            .map((r) => r.map((c) => (c === null ? "null" : String(c))).join(" | ")),
        ].join("\n")
      : "";
  const sqlSnippet = (sqlData.sql || "").replace(/\s+/g, " ").trim().slice(0, 68);

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={sqlData.ok ? undefined : "error"} className="text-xs">
          <TraceIcon>
            {sqlData.ok ? (
              <ShieldCheckIcon className="text-emerald-400" />
            ) : (
              <ShieldAlertIcon className="text-destructive" />
            )}
          </TraceIcon>
          <TraceTitle className="flex items-center gap-1.5 flex-wrap">
            <span className="font-medium text-foreground/90">
              {sqlData.ok
                ? `SQL (${sqlData.row_count ?? sqlData.rows?.length ?? 0} rows • ${sqlData.elapsed_ms ?? 0} ms)`
                : "SQL Failed"}
            </span>
            {callerTag && (
              <Badge
                variant="outline"
                className={`text-[10px] font-mono ${getActorStyle(callerTag)}`}
              >
                {callerTag}
              </Badge>
            )}
            {sqlSnippet && (
              <span className="font-mono text-[11px] text-muted-foreground truncate max-w-[320px]">
                {sqlSnippet}
                {(sqlData.sql || "").trim().length > 68 ? "…" : ""}
              </span>
            )}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <div className="space-y-1 py-0.5 text-xs">
          {sqlData.table_file && (
            <div className="font-mono text-[10px] text-muted-foreground">
              traces/tables/{sqlData.table_file}
            </div>
          )}
          {sqlData.sql && <CompactTextBlock label="Query" text={sqlData.sql} mono />}
          {!sqlData.ok && sqlData.error && (
            <StackTraceBlock title="SQL Error" errorText={sqlData.error} />
          )}
          {rowsText && <CompactTextBlock label="Rows" text={rowsText} mono />}
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

export function TraceTimeline({
  events,
  isRunning,
}: {
  events: RunEvent[];
  isRunning?: boolean;
}) {
  const reasoningEvents = events.filter((e) => e.event_type === "reasoning");
  const stepEvents = events.filter((e) =>
    [
      "subagent_started",
      "subagent_finished",
      "tool_call_started",
      "tool_call_finished",
      "sql_executed",
      "critic_verdict",
      "clarification_requested",
      "clarification_answered",
      "error",
    ].includes(e.event_type)
  );

  if (stepEvents.length === 0 && reasoningEvents.length === 0) return null;

  const hasClarificationRequest = stepEvents.some(
    (e) => e.event_type === "clarification_requested"
  );
  const hasClarificationAnswer = stepEvents.some(
    (e) => e.event_type === "clarification_answered"
  );

  const finishedIds = new Set(
    stepEvents
      .filter(
        (e) =>
          e.event_type === "subagent_finished" || e.event_type === "tool_call_finished"
      )
      .map((e) => e.payload?.tool_call_id)
      .filter(Boolean)
  );

  const subagentOutputs = new Map<string, string>();
  stepEvents
    .filter((e) => e.event_type === "subagent_finished")
    .forEach((e) => {
      if (e.payload?.tool_call_id) {
        subagentOutputs.set(e.payload.tool_call_id, e.payload.output || "");
      }
    });

  const sqlToolCallIds = new Set(
    stepEvents
      .filter((e) => e.event_type === "sql_executed" && e.payload?.tool_call_id)
      .map((e) => String(e.payload.tool_call_id))
  );
  const sqlKeySet = new Set(
    stepEvents
      .filter((e) => e.event_type === "sql_executed" && e.payload?.sql)
      .map(
        (e) =>
          `${e.payload?.parent_tool_call_id || ""}::${String(e.payload.sql).trim()}`
      )
  );

  const toolOutputs = new Map<string, string>();
  stepEvents
    .filter((e) => e.event_type === "tool_call_finished")
    .forEach((e) => {
      if (e.payload?.tool_call_id) {
        toolOutputs.set(e.payload.tool_call_id, e.payload.output_preview || "");
      }
    });

  const subagentCountByType = new Map<string, number>();
  const subagentInfoByCallId = new Map<
    string,
    { name: string; instance: string }
  >();
  stepEvents
    .filter((e) => e.event_type === "subagent_started")
    .forEach((e) => {
      const name = String(e.payload?.subagent || "subagent");
      const nextCount = (subagentCountByType.get(name) || 0) + 1;
      subagentCountByType.set(name, nextCount);
      const instance = String(
        e.payload?.subagent_instance || `${name} #${nextCount}`
      );
      if (e.payload?.tool_call_id) {
        subagentInfoByCallId.set(e.payload.tool_call_id, { name, instance });
      }
    });

  const formatSubagentTag = (
    actor: string,
    parentTcId?: string,
    explicitInstance?: string
  ): string => {
    const info = parentTcId ? subagentInfoByCallId.get(parentTcId) : undefined;
    const baseName = info?.name || actor;
    const count = subagentCountByType.get(baseName) || 0;
    if (count > 1) {
      return explicitInstance || info?.instance || baseName;
    }
    return baseName;
  };

  // Nest tool_call_started / sql_executed inside their spawning subagent_started
  const childrenByParentCallId = new Map<string, RunEvent[]>();
  const rootEvents: RunEvent[] = [];

  for (const ev of stepEvents) {
    const parentId = ev.payload?.parent_tool_call_id as string | undefined;
    if (
      parentId &&
      subagentInfoByCallId.has(parentId) &&
      ev.event_type !== "subagent_started"
    ) {
      const list = childrenByParentCallId.get(parentId) || [];
      list.push(ev);
      childrenByParentCallId.set(parentId, list);
    } else {
      rootEvents.push(ev);
    }
  }

  const subagentCount = stepEvents.filter((e) => e.event_type === "subagent_started").length;
  const toolCount = stepEvents.filter((e) => e.event_type === "tool_call_started").length;
  const sqlCount = stepEvents.filter((e) => e.event_type === "sql_executed").length;

  // Live active subagent/tool status (continuously visible even when Chain of Thought is minimized)
  const activeSubagents = stepEvents.filter(
    (e) =>
      e.event_type === "subagent_started" &&
      (!e.payload?.tool_call_id || !finishedIds.has(e.payload.tool_call_id))
  );
  const activeTools = stepEvents.filter(
    (e) =>
      e.event_type === "tool_call_started" &&
      (!e.payload?.tool_call_id || !finishedIds.has(e.payload.tool_call_id)) &&
      !(e.payload?.tool === "ask_clarification" && hasClarificationRequest)
  );

  let liveStatusLabel = "";
  if (isRunning) {
    if (activeTools.length > 0) {
      const toolSummaries = activeTools.map((t) => {
        const caller = formatSubagentTag(
          String(t.payload?.subagent || t.actor || "orchestrator"),
          t.payload?.parent_tool_call_id,
          t.payload?.subagent_instance
        );
        return `${caller}: ${t.payload?.tool || "tool"}`;
      });
      liveStatusLabel =
        toolSummaries.length === 1
          ? `Running ${toolSummaries[0]}`
          : `Running ${toolSummaries.length} tools (${toolSummaries.slice(0, 2).join(", ")}${toolSummaries.length > 2 ? ", ..." : ""})`;
    } else if (activeSubagents.length > 0) {
      const saSummaries = activeSubagents.map((s) =>
        formatSubagentTag(
          String(s.payload?.subagent || "subagent"),
          s.payload?.tool_call_id,
          s.payload?.subagent_instance
        )
      );
      liveStatusLabel =
        saSummaries.length === 1
          ? `Running ${saSummaries[0]}...`
          : `Running ${saSummaries.length} subagents (${saSummaries.join(", ")})`;
    } else {
      liveStatusLabel = "Thinking (orchestrator)...";
    }
  } else if (hasClarificationRequest && !hasClarificationAnswer) {
    liveStatusLabel = "Awaiting clarification";
  }

  const hasSchemaDiscovery = stepEvents.some(
    (e) =>
      e.event_type === "tool_call_started" &&
      ["describe_schema", "profile_column"].includes(e.payload?.tool)
  );
  const hasSqlWork = subagentCountByType.has("sql_writer") || sqlCount > 0;
  const hasCriticWork = subagentCountByType.has("critic");
  const hasPlotterWork = subagentCountByType.has("plotter");
  const isRunFinished = events.some((e) => e.event_type === "run_finished");

  const renderToolOrSqlOrVerdict = (ev: RunEvent) => {
    if (ev.event_type === "clarification_requested") {
      const q = String(ev.payload?.question || "Clarification requested");
      const opts = Array.isArray(ev.payload?.options) ? ev.payload.options : [];
      return (
        <div key={ev.seq} className="space-y-1 py-0.5 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <HelpCircleIcon className="size-3.5 shrink-0 text-amber-400" />
            <span className="font-semibold text-foreground">Clarification Asked</span>
            <Badge
              variant="outline"
              className={`text-[10px] ${
                hasClarificationAnswer
                  ? "border-emerald-500/40 text-emerald-300"
                  : "border-amber-500/40 text-amber-300"
              }`}
            >
              {hasClarificationAnswer ? "answered" : "awaiting reply"}
            </Badge>
          </div>
          <CompactTextBlock label="Question" text={q} />
          {opts.length > 0 && (
            <CompactTextBlock label="Options" text={opts.join(" • ")} />
          )}
        </div>
      );
    }

    if (ev.event_type === "clarification_answered") {
      const ans = String(ev.payload?.answer || "");
      const q = ev.payload?.question ? String(ev.payload.question) : "";
      return (
        <div key={ev.seq} className="space-y-1 py-0.5 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <MessageSquareCheckIcon className="size-3.5 shrink-0 text-emerald-400" />
            <span className="font-semibold text-foreground">Clarification Recorded</span>
            <Badge
              variant="outline"
              className="text-[10px] border-emerald-500/40 text-emerald-300"
            >
              user reply
            </Badge>
          </div>
          {q && <CompactTextBlock label="Prompt" text={q} />}
          <CompactTextBlock label="Answer" text={ans} />
        </div>
      );
    }

    if (ev.event_type === "tool_call_started") {
      const tcId = ev.payload?.tool_call_id;
      const isAskClarification = ev.payload?.tool === "ask_clarification";
      const isDone =
        (tcId ? finishedIds.has(tcId) : false) ||
        (isAskClarification && hasClarificationRequest);
      if (
        ev.payload?.tool === "run_sql" &&
        isDone &&
        ((tcId && sqlToolCallIds.has(String(tcId))) ||
          sqlKeySet.has(
            `${ev.payload?.parent_tool_call_id || ""}::${String(
              ev.payload?.args?.sql || ""
            ).trim()}`
          ))
      ) {
        return null;
      }
      const output = tcId ? toolOutputs.get(tcId) : undefined;
      const callerTag = formatSubagentTag(
        String(ev.payload?.subagent || ev.actor || "orchestrator"),
        ev.payload?.parent_tool_call_id,
        ev.payload?.subagent_instance
      );
      const argsStr = JSON.stringify(ev.payload?.args || {}, null, 2);
      const statusText =
        isAskClarification && hasClarificationRequest
          ? hasClarificationAnswer
            ? "answered"
            : "awaiting reply"
          : isDone
          ? "done"
          : "running";

      return (
        <TraceCollapsible key={ev.seq}>
          <TraceCollapsibleTrigger>
            <TraceLine status={isDone ? undefined : "running"} className="text-xs">
              <TraceIcon>
                <WrenchIcon className="text-amber-400" />
              </TraceIcon>
              <TraceTitle className="flex items-center gap-2 flex-wrap">
                <span>
                  Tool:{" "}
                  <span className="font-mono text-foreground">
                    {ev.payload?.tool}
                  </span>
                </span>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-mono ${getActorStyle(callerTag)}`}
                >
                  {callerTag}
                </Badge>
              </TraceTitle>
              <TraceDescription className="text-[11px]">
                {statusText}
              </TraceDescription>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <div className="space-y-1 py-0.5">
              <CompactTextBlock label="Args" text={argsStr} mono />
              {output && ev.payload?.tool !== "run_sql" && (
                <CompactTextBlock label="Output" text={output} mono />
              )}
            </div>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      );
    }

    if (ev.event_type === "sql_executed") {
      const sqlData = ev.payload as SqlResultTable;
      const callerTag = formatSubagentTag(
        String(sqlData.subagent || ev.actor || "orchestrator"),
        sqlData.parent_tool_call_id,
        sqlData.subagent_instance
      );
      return <CompactSqlEntry key={ev.seq} sqlData={sqlData} callerTag={callerTag} />;
    }

    if (ev.event_type === "critic_verdict") {
      const isPass = ev.payload?.verdict === "PASS";
      return (
        <div key={ev.seq} className="space-y-1 py-0.5 text-xs">
          <div className="flex items-center gap-2">
            {isPass ? (
              <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlertIcon className="size-3.5 shrink-0 text-destructive" />
            )}
            <span className="font-semibold text-foreground">Critic Verdict</span>
            <Badge
              variant={isPass ? "default" : "destructive"}
              className="text-[10px]"
            >
              {ev.payload?.verdict}
            </Badge>
          </div>
          {ev.payload?.details && (
            <CompactTextBlock label="Audit" text={String(ev.payload.details)} />
          )}
        </div>
      );
    }

    if (ev.event_type === "error") {
      return (
        <StackTraceBlock
          key={ev.seq}
          title="Agent Error"
          errorText={String(ev.payload?.error || "Unknown error")}
        />
      );
    }

    return null;
  };

  return (
    <div className="space-y-1.5">
      {/* AI Elements Reasoning Pattern */}
      {reasoningEvents.length > 0 && (
        <Trace className="py-0.5">
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine status={isRunning ? "running" : undefined}>
                <TraceIcon>
                  <BrainCircuitIcon className="text-purple-400" />
                </TraceIcon>
                <TraceTitle className="font-medium text-foreground">
                  Reasoning
                </TraceTitle>
                <TraceDescription>
                  {reasoningEvents.length} thought blocks
                </TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <div className="space-y-1.5 py-0.5">
                {reasoningEvents.map((r) => {
                  const tag = formatSubagentTag(
                    String(r.actor || "orchestrator"),
                    r.payload?.parent_tool_call_id,
                    r.payload?.subagent_instance
                  );
                  return (
                    <CompactTextBlock
                      key={r.seq}
                      label={tag}
                      text={String(r.payload?.text || "")}
                    />
                  );
                })}
              </div>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
      )}

      {/* AI Elements Chain of Thought (compact, text-first, borderless) */}
      {stepEvents.length > 0 && (
        <Trace className="py-0.5">
          <TraceCollapsible defaultOpen>
            <TraceCollapsibleTrigger>
              <TraceLine status={isRunning ? "running" : undefined}>
                <TraceIcon>
                  <ListChecksIcon className="text-primary" />
                </TraceIcon>
                <TraceTitle className="font-medium text-foreground flex items-center gap-2 flex-wrap">
                  <span>Chain of Thought</span>
                  {liveStatusLabel && (
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-mono gap-1.5 ${
                        isRunning
                          ? "border-primary/40 bg-primary/10 text-primary"
                          : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                      }`}
                    >
                      {isRunning && (
                        <span className="size-1.5 rounded-full bg-primary animate-pulse" />
                      )}
                      {liveStatusLabel}
                    </Badge>
                  )}
                </TraceTitle>
                <TraceDescription>
                  {subagentCount} subagents • {toolCount} tools • {sqlCount} SQL
                </TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <div className="flex flex-col gap-1.5 py-0.5">
                {(hasSchemaDiscovery || hasSqlWork || hasCriticWork || hasPlotterWork) && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-1 text-[11px] text-muted-foreground">
                    {hasSchemaDiscovery && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2Icon className="size-3 text-emerald-400" />
                        Schema
                      </span>
                    )}
                    {hasSqlWork && (
                      <span className="inline-flex items-center gap-1">
                        {sqlCount > 0 || isRunFinished ? (
                          <CheckCircle2Icon className="size-3 text-emerald-400" />
                        ) : (
                          <CircleDotIcon className="size-3 text-amber-400 animate-pulse" />
                        )}
                        SQL
                      </span>
                    )}
                    {hasCriticWork && (
                      <span className="inline-flex items-center gap-1">
                        {stepEvents.some((e) => e.event_type === "critic_verdict") ? (
                          <CheckCircle2Icon className="size-3 text-emerald-400" />
                        ) : (
                          <CircleDotIcon className="size-3 text-amber-400 animate-pulse" />
                        )}
                        Critic
                      </span>
                    )}
                    {hasPlotterWork && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2Icon className="size-3 text-purple-400" />
                        Plotter
                      </span>
                    )}
                  </div>
                )}

                {rootEvents.map((ev) => {
                  if (ev.event_type === "subagent_started") {
                    const tcId = ev.payload?.tool_call_id;
                    const isDone = tcId ? finishedIds.has(tcId) : false;
                    const output = tcId ? subagentOutputs.get(tcId) : undefined;
                    const saLabel = formatSubagentTag(
                      String(ev.payload?.subagent || "subagent"),
                      tcId,
                      ev.payload?.subagent_instance
                    );
                    const nestedChildren = tcId
                      ? childrenByParentCallId.get(tcId) || []
                      : [];
                    const nestedToolCount = nestedChildren.filter(
                      (c) => c.event_type === "tool_call_started"
                    ).length;

                    const hasVerdictChild = nestedChildren.some(
                      (c) => c.event_type === "critic_verdict"
                    );

                    return (
                      <TraceCollapsible key={ev.seq}>
                        <TraceCollapsibleTrigger>
                          <TraceLine status={isDone ? undefined : "running"} className="text-xs">
                            <TraceIcon>
                              <BotIcon className="text-sky-400" />
                            </TraceIcon>
                            <TraceTitle className="font-medium text-foreground flex items-center gap-2">
                              <span>Subagent:</span>
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-mono ${getActorStyle(saLabel)}`}
                              >
                                {saLabel}
                              </Badge>
                            </TraceTitle>
                            <TraceDescription className="text-[11px]">
                              {nestedToolCount > 0 ? `${nestedToolCount} tools • ` : ""}
                              {isDone ? "completed" : "running..."}
                            </TraceDescription>
                          </TraceLine>
                        </TraceCollapsibleTrigger>
                        <TraceCollapsibleContent>
                          <div className="space-y-1 text-xs py-0.5">
                            {ev.payload?.description && (
                              <CompactTextBlock
                                label="Task"
                                text={String(ev.payload.description)}
                              />
                            )}
                            {nestedChildren.map((child) =>
                              renderToolOrSqlOrVerdict(child)
                            )}
                            {output && !hasVerdictChild && (
                              <CompactTextBlock label="Output" text={output} />
                            )}
                          </div>
                        </TraceCollapsibleContent>
                      </TraceCollapsible>
                    );
                  }

                  return renderToolOrSqlOrVerdict(ev);
                })}
              </div>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
      )}
    </div>
  );
}
