"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { BookOpenIcon, DatabaseIcon } from "lucide-react";
import type { RunEvent } from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface TableCatalogEntry {
  name: string;
  row_count: number;
  columns: { name: string; type: string }[];
}

let cachedCatalog: TableCatalogEntry[] | null = null;
let catalogPromise: Promise<TableCatalogEntry[]> | null = null;

export function useTableCatalog(): TableCatalogEntry[] {
  const [catalog, setCatalog] = useState<TableCatalogEntry[]>(cachedCatalog || []);

  useEffect(() => {
    if (cachedCatalog) {
      setCatalog(cachedCatalog);
      return;
    }
    if (!catalogPromise) {
      catalogPromise = fetch(`${API_BASE}/api/tables`)
        .then((res) => (res.ok ? res.json() : { tables: [] }))
        .then((data) => {
          const tables = Array.isArray(data?.tables) ? data.tables : [];
          cachedCatalog = tables;
          return tables;
        })
        .catch(() => []);
    }
    catalogPromise.then((tables) => setCatalog(tables));
  }, []);

  return catalog;
}

function extractSqlTableIdentifiers(sqlTexts: string): string[] {
  const matches = new Set<string>();
  const re = /\b(?:from|join)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sqlTexts)) !== null) {
    matches.add(m[1].toLowerCase());
  }
  return Array.from(matches);
}

export function SourcesAndCitations({ events }: { events: RunEvent[] }) {
  const catalog = useTableCatalog();
  const sqlTexts = events
    .filter((e) => e.event_type === "sql_executed")
    .map((e) => String(e.payload?.sql || ""))
    .join(" ");

  if (!sqlTexts) return null;

  const sqlLower = sqlTexts.toLowerCase();
  const knownNames = catalog.map((t) => t.name.toLowerCase());
  const usedTables =
    knownNames.length > 0
      ? knownNames.filter((name) => new RegExp(`\\b${name}\\b`, "i").test(sqlLower))
      : extractSqlTableIdentifiers(sqlTexts);

  if (usedTables.length === 0) return null;

  const catalogByName = new Map(
    catalog.map((t) => [t.name.toLowerCase(), t])
  );

  const semanticUsed = events.some(
    (e) =>
      e.event_type === "run_started" && e.payload?.flags?.enable_semantic_layer
  );

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1 mt-2">
      <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <BookOpenIcon className="size-3 text-primary" />
        Sources:
      </span>
      {usedTables.map((tbl) => {
        const meta = catalogByName.get(tbl.toLowerCase());
        return (
          <HoverCard key={tbl}>
            <HoverCardTrigger
              render={
                <Badge
                  variant="outline"
                  className="cursor-pointer font-mono text-[10px] gap-1 hover:border-primary/60"
                >
                  <DatabaseIcon className="size-2.5 text-primary" />
                  {tbl}
                </Badge>
              }
            />
            <HoverCardContent className="w-72 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-primary">{tbl}</span>
                {meta && (
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {meta.row_count.toLocaleString()} rows
                  </Badge>
                )}
              </div>
              {meta?.columns && (
                <p className="text-[11px] text-muted-foreground font-mono leading-relaxed">
                  {meta.columns.slice(0, 8).map((c) => c.name).join(", ")}
                  {meta.columns.length > 8 ? `, +${meta.columns.length - 8} more` : ""}
                </p>
              )}
            </HoverCardContent>
          </HoverCard>
        );
      })}
      {semanticUsed && (
        <HoverCard>
          <HoverCardTrigger
            render={
              <Badge
                variant="secondary"
                className="cursor-pointer font-mono text-[10px] hover:border-primary/60"
              >
                metrics.yaml
              </Badge>
            }
          />
          <HoverCardContent className="w-72 text-xs space-y-1">
            <div className="font-semibold text-foreground">Active Semantic Layer</div>
            <p className="text-muted-foreground">
              Metric expressions, required filters, and conventions loaded from{" "}
              <span className="font-mono text-primary">semantic_layer/metrics.yaml</span>.
            </p>
          </HoverCardContent>
        </HoverCard>
      )}
    </div>
  );
}
