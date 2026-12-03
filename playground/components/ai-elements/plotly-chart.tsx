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
    <Card
      className={`border-primary/25 bg-[#0b0f19] overflow-hidden transition-all duration-200 ${
        expanded ? "w-full" : "w-full max-w-md"
      }`}
    >
      <CardHeader
        onClick={() => setExpanded((v) => !v)}
        title={expanded ? "Click to shrink chart preview" : "Click to enlarge chart to full width & height"}
        className="py-2 px-3 flex flex-row items-center justify-between gap-2 border-b border-border/40 cursor-pointer hover:bg-muted/20 transition-colors select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3Icon className="size-3.5 text-primary shrink-0" />
          <CardTitle className="text-xs font-medium truncate text-foreground">
            {title}
          </CardTitle>
          {callerTag && (
            <Badge
              variant="outline"
              className="text-[10px] font-mono border-purple-500/40 bg-purple-500/10 text-purple-300 shrink-0"
            >
              {callerTag}
            </Badge>
          )}
        </div>
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-6 px-1.5 text-[10px] gap-1 text-muted-foreground hover:text-foreground"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? "Shrink chart" : "Enlarge chart"}
          >
            {expanded ? (
              <>
                <Minimize2Icon className="size-3" />
                <span>Shrink</span>
              </>
            ) : (
              <>
                <Maximize2Icon className="size-3" />
                <span>Enlarge</span>
              </>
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
      <CardContent className="p-0 bg-[#0b0f19]">
        <iframe
          title={title}
          sandbox="allow-scripts"
          srcDoc={html || undefined}
          src={!html && plotFile ? `${API_BASE}/api/plots/${encodeURIComponent(plotFile)}` : undefined}
          className="w-full border-0 bg-[#0b0f19] block"
          style={{ height: expanded ? "min(68vh, 640px)" : "250px" }}
        />
      </CardContent>
    </Card>
  );
}
