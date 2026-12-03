"use client";

import { Progress } from "@/components/ui/progress";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { GaugeIcon } from "lucide-react";
import type { ChatTurn } from "@/lib/types";

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatWindow(ctx?: number | null): string {
  if (!ctx || ctx <= 0) return "N/A";
  if (ctx >= 1_000_000) {
    const m = ctx / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(2)}M`;
  }
  return `${Math.round(ctx / 1000)}k`;
}

export function ContextMeter({
  turns,
  contextLength,
  modelLabel,
}: {
  turns: ChatTurn[];
  contextLength?: number | null;
  modelLabel?: string;
}) {
  const totalEvents = turns.reduce((acc, t) => acc + t.events.length, 0);
  const totalSql = turns.reduce(
    (acc, t) => acc + t.events.filter((e) => e.event_type === "sql_executed").length,
    0
  );

  // Prefer actual usage_metadata returned by OpenRouter when available
  let realTotalTokens = 0;
  let realContextTokens = 0;
  for (const t of turns) {
    const fin = t.events.find((e) => e.event_type === "run_finished");
    const tu = fin?.payload?.token_usage;
    if (tu) {
      realTotalTokens += Number(tu.total_tokens || 0);
      if (Number(tu.context_tokens || 0) > 0) {
        realContextTokens = Number(tu.context_tokens);
      }
    }
  }

  const totalChars = turns.reduce((acc, t) => {
    const evChars = t.events.reduce(
      (s, e) => s + JSON.stringify(e.payload || {}).length,
      0
    );
    return acc + t.question.length + t.answer.length + evChars;
  }, 0);
  const usedTokens = realContextTokens > 0 ? realContextTokens : Math.round(totalChars / 4);
  const maxCtx = contextLength && contextLength > 0 ? contextLength : null;
  const tokenPct = maxCtx
    ? Math.min(100, Number(((usedTokens / maxCtx) * 100).toFixed(2)))
    : 0;

  const latestTurn = turns[turns.length - 1];
  const latestSteps = latestTurn
    ? latestTurn.events.filter((e) =>
        ["tool_call_started", "subagent_started"].includes(e.event_type)
      ).length
    : 0;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="h-8 gap-2 text-xs font-mono">
            <GaugeIcon className="size-3.5 text-primary" />
            <span>
              {formatTokens(usedTokens)} / {formatWindow(maxCtx)}
            </span>
          </Button>
        }
      />
      <PopoverContent className="w-64 sm:w-76 max-w-[92vw] text-xs space-y-3" align="end">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between font-medium gap-2">
            <span className="truncate">{modelLabel || "Model Context"}</span>
            <span className="font-mono text-primary shrink-0">
              {maxCtx ? `${tokenPct}%` : "Unknown"}
            </span>
          </div>
          <Progress value={tokenPct} className="h-1.5" />
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono">
            <span>{realContextTokens > 0 ? "Actual API tokens" : "Estimated tokens"}</span>
            <span>
              {usedTokens.toLocaleString()} / {maxCtx ? maxCtx.toLocaleString() : "N/A"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground pt-2 border-t">
          <span>OpenRouter context:</span>
          <span className="font-mono text-right text-foreground">
            {maxCtx ? `${maxCtx.toLocaleString()} tok` : "Unavailable"}
          </span>
          {realTotalTokens > 0 && (
            <>
              <span>Cumulative API tokens:</span>
              <span className="font-mono text-right text-foreground">
                {realTotalTokens.toLocaleString()}
              </span>
            </>
          )}
          <span>Latest turn steps:</span>
          <span className="font-mono text-right text-foreground">{latestSteps}/30</span>
          <span>Total trace events:</span>
          <span className="font-mono text-right text-foreground">{totalEvents}</span>
          <span>SQL queries run:</span>
          <span className="font-mono text-right text-foreground">{totalSql}</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
