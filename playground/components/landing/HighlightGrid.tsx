"use client";

export function HighlightGrid({
  rows,
  className = "",
}: {
  rows: { label: string; category?: string; logo?: string }[][];
  className?: string;
}) {
  return (
    <div className={`space-y-3 ${className}`}>
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {row.map((item) => (
            <div
              key={item.label}
              className="group relative flex items-center gap-3 overflow-hidden rounded-xl border border-border bg-card px-4 py-3.5 transition hover:border-amber-500/60 hover:bg-amber-500/5"
            >
              {item.logo && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white p-1.5 shadow-xs">
                  <img
                    src={item.logo}
                    alt={item.label}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate font-mono text-sm font-semibold text-foreground">
                  {item.label}
                </div>
                {item.category && (
                  <div className="truncate font-mono text-[11px] text-muted-foreground">
                    {item.category}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
