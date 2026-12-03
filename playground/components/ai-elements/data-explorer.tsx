"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DatabaseIcon, RefreshCwIcon, TableIcon } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface TableMeta {
  name: string;
  row_count: number;
  columns: { name: string; type: string }[];
}

interface TablePreview {
  name: string;
  columns: { name: string; type: string }[];
  rows: any[][];
}

export function DataExplorer() {
  const [tables, setTables] = useState<TableMeta[]>([]);
  const [selected, setSelected] = useState<string>("orders");
  const [preview, setPreview] = useState<TablePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTables = async () => {
    setErrorMsg(null);
    const res = await fetch(`${API_BASE}/api/tables`);
    if (!res.ok) throw new Error(`Failed to load /api/tables (${res.status})`);
    const data = await res.json();
    setTables(data.tables);
  };

  const loadPreview = async (name: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/tables/${name}?limit=20`);
      if (!res.ok) throw new Error(`Failed to load /api/tables/${name} (${res.status})`);
      const data = await res.json();
      setPreview(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTables().catch((err) => setErrorMsg(String(err?.message || err)));
  }, []);

  useEffect(() => {
    if (selected) {
      loadPreview(selected).catch((err) => setErrorMsg(String(err?.message || err)));
    }
  }, [selected]);

  const currentMeta = tables.find((t) => t.name === selected);

  return (
    <div className="max-w-6xl mx-auto w-full grid grid-cols-1 md:grid-cols-4 gap-3 sm:gap-4 h-full min-h-0">
      <Card className="md:col-span-1 flex flex-col min-h-0">
        <CardHeader className="pb-2 sm:pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <DatabaseIcon className="size-4 text-primary" />
            Olist Tables ({tables.length})
          </CardTitle>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() =>
              loadTables().catch((err) => setErrorMsg(String(err?.message || err)))
            }
          >
            <RefreshCwIcon className="size-3.5" />
          </Button>
        </CardHeader>
        <CardContent className="flex flex-row md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto pb-3 md:pb-4">
          {tables.map((t) => (
            <button
              key={t.name}
              onClick={() => setSelected(t.name)}
              className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 md:py-2 text-left text-xs transition-colors shrink-0 ${
                selected === t.name
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted text-foreground border md:border-0"
              }`}
            >
              <span className="font-mono flex items-center gap-1.5 truncate">
                <TableIcon className="size-3.5 shrink-0" />
                {t.name}
              </span>
              <Badge
                variant={selected === t.name ? "secondary" : "outline"}
                className="text-[10px] tabular-nums hidden sm:inline-flex"
              >
                {t.row_count.toLocaleString()}
              </Badge>
            </button>
          ))}
        </CardContent>
      </Card>

      <Card className="md:col-span-3 flex flex-col min-w-0">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-mono">{selected}</CardTitle>
            {currentMeta && (
              <div className="flex flex-wrap gap-1.5">
                {currentMeta.columns.map((c) => (
                  <Badge key={c.name} variant="outline" className="text-[10px] font-mono">
                    {c.name}: {c.type}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex-1 overflow-auto">
          {errorMsg ? (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive font-mono">
              {errorMsg}
            </div>
          ) : loading ? (
            <p className="text-xs text-muted-foreground">Loading sample rows...</p>
          ) : preview && preview.rows ? (
            <div className="rounded-md border overflow-auto max-h-[540px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    {preview.columns.map((c) => (
                      <TableHead key={c.name} className="text-xs font-mono whitespace-nowrap">
                        {c.name}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.map((row, idx) => (
                    <TableRow key={idx}>
                      {row.map((cell, cIdx) => (
                        <TableCell key={cIdx} className="text-xs font-mono whitespace-nowrap">
                          {cell === null ? (
                            <span className="text-muted-foreground italic">null</span>
                          ) : (
                            String(cell)
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Start FastAPI backend (`uvicorn api.main:app --reload`) to browse DuckDB tables.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
