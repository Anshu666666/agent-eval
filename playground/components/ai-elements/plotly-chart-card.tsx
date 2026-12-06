"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { getPlotUrl } from "@/lib/backend"
import type { BackendMode } from "@/lib/types"
import {
  BarChart3Icon,
  DownloadIcon,
  ExternalLinkIcon,
  Maximize2Icon,
} from "lucide-react"

interface PlotlyChartCardProps {
  title: string
  plotFile?: string
  html?: string
  subtitle?: string
  mode: BackendMode
}

export function PlotlyChartCard({
  title,
  plotFile,
  html,
  subtitle,
  mode,
}: PlotlyChartCardProps) {
  const [loaded, setLoaded] = React.useState(Boolean(html))
  const plotUrl = plotFile ? getPlotUrl(plotFile) : ""

  if (!html && !plotFile) return null

  const handleDownload = () => {
    if (html) {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = plotFile || "plotly_chart.html"
      a.click()
      URL.revokeObjectURL(url)
    } else if (plotUrl) {
      window.open(plotUrl, "_blank", "noopener,noreferrer")
    }
  }

  return (
    <Card size="sm" className="w-full overflow-hidden">
      <CardHeader className="border-b">
        <div className="flex items-center gap-2">
          <BarChart3Icon className="size-4 text-teal-600 dark:text-teal-400" />
          <CardTitle>{title}</CardTitle>
          <Badge variant="outline" className="font-mono text-[11px]">
            Plotly HTML
          </Badge>
        </div>
        {subtitle && <CardDescription>{subtitle}</CardDescription>}
        <CardAction>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleDownload}
              aria-label="Download chart HTML"
            >
              <DownloadIcon />
            </Button>
            {mode === "live" && plotUrl && (
              <Button
                variant="ghost"
                size="icon-xs"
                nativeButton={false}
                render={
                  <a
                    href={plotUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open chart in new tab"
                  />
                }
              >
                <ExternalLinkIcon />
              </Button>
            )}
            <Dialog>
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label="Expand chart"
                  />
                }
              >
                <Maximize2Icon data-icon="inline-start" />
                <span>Expand</span>
              </DialogTrigger>
              <DialogContent className="w-full sm:max-w-4xl">
                <DialogHeader>
                  <DialogTitle>{title}</DialogTitle>
                  <DialogDescription>
                    Interactive analytical chart artifact{" "}
                    {plotFile ? `(${plotFile})` : ""}
                  </DialogDescription>
                </DialogHeader>
                {mode === "live" ? (
                  <iframe
                    srcDoc={html || undefined}
                    src={!html && plotUrl ? plotUrl : undefined}
                    sandbox="allow-scripts"
                    title={title}
                    className="h-[70vh] w-full rounded-lg border bg-background"
                  />
                ) : (
                  <SandboxRevenueChart title={title} large />
                )}
              </DialogContent>
            </Dialog>
          </div>
        </CardAction>
      </CardHeader>

      <CardContent className="pt-3">
        {mode === "live" ? (
          <div className="relative h-80 w-full overflow-hidden rounded-lg border bg-background">
            {!loaded && <Skeleton className="absolute inset-0 size-full" />}
            <iframe
              srcDoc={html || undefined}
              src={!html && plotUrl ? plotUrl : undefined}
              sandbox="allow-scripts"
              title={title}
              onLoad={() => setLoaded(true)}
              className="size-full border-0"
            />
          </div>
        ) : (
          <SandboxRevenueChart title={title} />
        )}
      </CardContent>
    </Card>
  )
}

function SandboxRevenueChart({
  title,
  large = false,
}: {
  title: string
  large?: boolean
}) {
  const points = [
    { label: "Q1 2018", value: 1184 },
    { label: "Q2 2018", value: 1357 },
    { label: "Q3 2018", value: 1117 },
    { label: "Sep 2018*", value: 164 },
  ]
  const max = 1500

  return (
    <div
      className={`flex flex-col justify-between gap-3 rounded-lg border bg-muted/30 p-4 ${
        large ? "h-80" : "h-56"
      }`}
    >
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{title}</span>
        <span className="font-mono">R$ thousands · Olist SP</span>
      </div>
      <div className="flex flex-1 items-end gap-4 pt-4">
        {points.map((pt) => {
          const hPct = Math.max(8, Math.round((pt.value / max) * 100))
          return (
            <div
              key={pt.label}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
            >
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                R$ {pt.value}k
              </span>
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-t-md bg-blue-600/85 transition-colors hover:bg-blue-600 dark:bg-blue-500/85 dark:hover:bg-blue-500"
                  style={{ height: `${hPct}%` }}
                />
              </div>
              <span className="text-xs font-medium">{pt.label}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
