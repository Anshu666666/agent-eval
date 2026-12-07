"use client";

import { useEffect, useState } from "react";

export function TypingKeyboard({
  autoTypeText,
  typingSpeed = [45, 95],
  className = "",
}: {
  autoTypeText: string;
  typingSpeed?: [number, number];
  className?: string;
}) {
  const [displayed, setDisplayed] = useState("");

  useEffect(() => {
    let idx = 0;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      if (idx <= autoTypeText.length) {
        setDisplayed(autoTypeText.slice(0, idx));
        idx++;
        const delay =
          typingSpeed[0] + Math.random() * (typingSpeed[1] - typingSpeed[0]);
        timer = setTimeout(step, delay);
      } else {
        timer = setTimeout(() => {
          idx = 0;
          step();
        }, 2500);
      }
    };
    step();
    return () => clearTimeout(timer);
  }, [autoTypeText, typingSpeed]);

  return (
    <div
      className={`rounded-2xl border border-border bg-card p-6 shadow-sm ${className}`}
    >
      <div className="mb-3 flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
        <span className="ml-2 font-mono text-xs text-muted-foreground">
          eval_lens · natural-language query
        </span>
      </div>
      <div className="min-h-[3.5rem] rounded-lg border border-border bg-background/80 px-4 py-3 font-mono text-sm text-foreground">
        <span className="text-amber-500 mr-2">&gt;</span>
        {displayed}
        <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-amber-500 align-middle" />
      </div>
    </div>
  );
}
