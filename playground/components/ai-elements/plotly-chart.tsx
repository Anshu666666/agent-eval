"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BarChart3Icon, DownloadIcon, Maximize2Icon, Minimize2Icon } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export function PlotlyChartCard({
  title,
  html,
  plotFile,
  callerTag,
}: {
  title: string;
  html?: string;
  plotFile?: string;
  callerTag?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!html && !plotFile) return null;

  const downloadHtml = () => {
    if (html) {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = plotFile || "plotly_chart.html";
      a.click();
      URL.revokeObjectURL(url);
    } else if (plotFile) {
      window.open(`${API_BASE}/api/plots/${encodeURIComponent(plotFile)}`, "_blank");
    }
  };

  return (
    <Card className="border-primary/25 bg-card/70 overflow-hidden w-full">
      <CardHeader className="py-2 px-3 flex flex-row items-center justify-between gap-2 border-b border-border/50">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3Icon className="size-3.5 text-primary shrink-0" />
          <CardTitle className="text-xs font-medium truncate">{title}</CardTitle>
          {callerTag && (
            <Badge
              variant="outline"
              className="text-[10px] font-mono border-purple-500/40 bg-purple-500/10 text-purple-300 shrink-0"
            >
              {callerTag}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? "Compact height" : "Expand height"}
          >
            {expanded ? (
              <Minimize2Icon className="size-3.5" />
            ) : (
              <Maximize2Icon className="size-3.5" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={downloadHtml}
            title="Download interactive HTML"
          >
            <DownloadIcon className="size-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <iframe
          title={title}
          sandbox="allow-scripts"
          srcDoc={html || undefined}
          src={!html && plotFile ? `${API_BASE}/api/plots/${encodeURIComponent(plotFile)}` : undefined}
          className="w-full border-0 bg-transparent block"
          style={{ height: expanded ? "540px" : "390px" }}
        />
      </CardContent>
    </Card>
  );
}
