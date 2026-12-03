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
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2Icon, CircleDotIcon, ListTodoIcon } from "lucide-react";

interface TodoItem {
  content?: string;
  status?: string;
}

/**
 * Renders DeepAgents' native PlanningState `todos` strictly when emitted by TodoListMiddleware.
 * Never fabricates hardcoded plan steps.
 */
export function PlanPanel({ todos }: { todos: TodoItem[] }) {
  if (!todos || todos.length === 0) return null;

  const remaining = todos.filter((t) => t.status !== "completed");
  const completed = todos.filter((t) => t.status === "completed");
  const pct = Math.round((completed.length / todos.length) * 100);

  return (
    <Trace className="py-0.5">
      <TraceCollapsible defaultOpen={remaining.length > 0}>
        <TraceCollapsibleTrigger>
          <TraceLine status={remaining.some((t) => t.status === "in_progress") ? "running" : undefined}>
            <TraceIcon>
              <ListTodoIcon className="text-primary" />
            </TraceIcon>
            <TraceTitle className="font-medium text-foreground">
              Plan & Queue
            </TraceTitle>
            <TraceDescription>
              {completed.length}/{todos.length} done ({pct}%)
            </TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <div className="space-y-3 py-1">
            <Progress value={pct} className="h-1" />
            {remaining.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Queue • Remaining ({remaining.length})
                </div>
                {remaining.map((todo, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <CircleDotIcon
                        className={`size-3.5 shrink-0 ${
                          todo.status === "in_progress"
                            ? "text-amber-400 animate-pulse"
                            : "text-muted-foreground"
                        }`}
                      />
                      <span className="text-foreground truncate">{todo.content || "Step"}</span>
                    </div>
                    <Badge variant="outline" className="text-[10px] shrink-0">
                      {todo.status || "pending"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
            {completed.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Queue • Completed ({completed.length})
                </div>
                {completed.map((todo, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-400" />
                      <span className="line-through text-muted-foreground truncate">
                        {todo.content || "Step"}
                      </span>
                    </div>
                    <Badge variant="secondary" className="text-[10px] shrink-0">
                      done
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
