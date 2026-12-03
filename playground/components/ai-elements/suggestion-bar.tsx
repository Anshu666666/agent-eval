"use client";

import { Button } from "@/components/ui/button";
import { SparklesIcon } from "lucide-react";

const SUGGESTIONS = [
  {
    label: "Top 5 states by revenue",
    prompt: "What are the top 5 customer states by revenue in 2018?",
    tag: "Tier A • Multi-join",
  },
  {
    label: "Q2 vs Q3 2018 revenue drop",
    prompt: "Which state had the biggest drop in revenue from Q2 to Q3 2018?",
    tag: "Tier A • Date logic",
  },
  {
    label: "Top product categories",
    prompt: "What are the top 5 product categories in English by total GMV and average review score?",
    tag: "Tier B • Multi-part",
  },
  {
    label: "Monthly revenue trend (Chart)",
    prompt: "Plot a monthly revenue and order count trend chart for 2018.",
    tag: "Tier B • Plotter",
  },
  {
    label: "Unanswerable: Profit margin",
    prompt: "Which product category had the highest profit margin in 2018?",
    tag: "Tier D • Unanswerable",
  },
  {
    label: "Ambiguous: Recent sales",
    prompt: "How did recent sales perform by region?",
    tag: "Tier D • Clarification",
  },
];

export function SuggestionBar({
  onSelect,
  disabled,
  compact = false,
}: {
  onSelect: (prompt: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={
        compact
          ? "flex flex-nowrap overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap gap-1.5 sm:gap-2"
          : "flex flex-wrap justify-center gap-2"
      }
    >
      {SUGGESTIONS.map((s) => (
        <Button
          key={s.label}
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect(s.prompt)}
          className="h-auto py-1.5 px-2.5 sm:px-3 text-xs flex items-center gap-1.5 shrink-0"
        >
          <SparklesIcon className="size-3 text-primary shrink-0" />
          <span>{s.label}</span>
          <span className="hidden sm:inline text-[10px] text-muted-foreground">
            ({s.tag})
          </span>
        </Button>
      ))}
    </div>
  );
}
