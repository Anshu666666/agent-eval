"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function TapReveal({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <button
      type="button"
      onClick={() => setRevealed((r) => !r)}
      className={`group w-full max-w-sm rounded-xl border border-border bg-card p-5 text-left transition hover:border-amber-500/50 ${className}`}
    >
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          {label}
        </p>
        {revealed ? (
          <EyeOff className="h-4 w-4 text-muted-foreground" />
        ) : (
          <Eye className="h-4 w-4 text-muted-foreground" />
        )}
      </div>
      <p className="mt-2 font-mono text-sm font-medium text-foreground">
        {revealed ? value : "Click to reveal"}
      </p>
    </button>
  );
}
