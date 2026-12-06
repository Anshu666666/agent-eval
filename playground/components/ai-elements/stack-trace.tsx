"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ui/code-block"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import {
  AlertTriangleIcon,
  FileWarningIcon,
  LayersIcon,
} from "lucide-react"

interface ParsedFrame {
  raw: string
  fn: string
  location: string
  isFramework: boolean
}

function parseStackTrace(rawTrace: string): {
  headline: string
  frames: ParsedFrame[]
} {
  const lines = rawTrace
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

  const headline = lines[0] ?? "Unhandled runtime exception"
  const frames: ParsedFrame[] = []

  for (const line of lines.slice(1)) {
    const jsMatch = line.match(/^at\s+(.+?)\s+\((.+)\)$/)
    const pyMatch = line.match(/^File\s+"(.+?)",\s+line\s+(\d+),\s+in\s+(.+)$/)

    let fn = "anonymous"
    let location = line

    if (jsMatch) {
      fn = jsMatch[1]
      location = jsMatch[2]
    } else if (pyMatch) {
      fn = pyMatch[3]
      location = `${pyMatch[1]}:${pyMatch[2]}`
    } else if (!line.startsWith("at ") && !line.startsWith("File ")) {
      continue
    }

    const isFramework =
      location.includes("node_modules") ||
      location.includes("site-packages") ||
      location.includes("venv") ||
      location.includes("internal/") ||
      location.includes("langgraph") ||
      location.includes("next/")

    frames.push({ raw: line, fn, location, isFramework })
  }

  return { headline, frames }
}

interface StackTraceProps {
  title?: string
  error: string
  sqlContext?: string
  defaultOpen?: boolean
}

export function StackTrace({
  title,
  error,
  sqlContext,
  defaultOpen = true,
}: StackTraceProps) {
  const [open, setOpen] = React.useState(defaultOpen)
  const [frameworkOpen, setFrameworkOpen] = React.useState(false)
  const [showRaw, setShowRaw] = React.useState(false)

  const parsed = React.useMemo(() => parseStackTrace(error), [error])
  const appFrames = parsed.frames.filter((f) => !f.isFramework)
  const frameworkFrames = parsed.frames.filter((f) => f.isFramework)
  const displayTitle = title ?? `Failed: ${parsed.headline}`

  return (
    <Trace className="w-full">
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <AlertTriangleIcon />
            </TraceIcon>
            <TraceTitle>{displayTitle}</TraceTitle>
            {appFrames[0] && (
              <TraceDescription className="font-mono text-xs">
                {appFrames[0].location}
              </TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent>
          <div className="flex flex-col gap-3">
            {parsed.frames.length > 0 ? (
              <Trace>
                {appFrames.map((frame, idx) => (
                  <TraceLine key={`app-${idx}`}>
                    <TraceIcon>
                      <FileWarningIcon className="text-destructive" />
                    </TraceIcon>
                    <TraceTitle className="font-mono text-xs text-foreground">
                      {frame.fn}
                    </TraceTitle>
                    <TraceDescription className="font-mono text-xs">
                      {frame.location}
                    </TraceDescription>
                  </TraceLine>
                ))}

                {frameworkFrames.length > 0 && (
                  <TraceCollapsible
                    open={frameworkOpen}
                    onOpenChange={setFrameworkOpen}
                  >
                    <TraceCollapsibleTrigger>
                      <TraceLine>
                        <TraceIcon>
                          <LayersIcon />
                        </TraceIcon>
                        <TraceTitle>
                          {frameworkFrames.length} framework{" "}
                          {frameworkFrames.length === 1 ? "frame" : "frames"}
                        </TraceTitle>
                      </TraceLine>
                    </TraceCollapsibleTrigger>
                    <TraceCollapsibleContent>
                      <Trace>
                        {frameworkFrames.map((frame, idx) => (
                          <TraceLine key={`fw-${idx}`}>
                            <TraceTitle className="font-mono text-xs">
                              {frame.fn}
                            </TraceTitle>
                            <TraceDescription className="font-mono text-xs">
                              {frame.location}
                            </TraceDescription>
                          </TraceLine>
                        ))}
                      </Trace>
                    </TraceCollapsibleContent>
                  </TraceCollapsible>
                )}
              </Trace>
            ) : (
              <CodeBlock variant="destructive" size="sm">
                <CodeBlockHeader>
                  <CodeBlockTitle>Error Trace</CodeBlockTitle>
                  <CodeBlockActions>
                    <CodeBlockCopyButton value={error} />
                  </CodeBlockActions>
                </CodeBlockHeader>
                <CodeBlockContent wrap lineNumbers>
                  {error}
                </CodeBlockContent>
              </CodeBlock>
            )}

            {sqlContext && (
              <CodeBlock size="sm">
                <CodeBlockHeader>
                  <CodeBlockTitle>Failing SQL Statement</CodeBlockTitle>
                  <CodeBlockActions>
                    <CodeBlockCopyButton value={sqlContext} />
                  </CodeBlockActions>
                </CodeBlockHeader>
                <CodeBlockContent wrap lineNumbers>
                  {sqlContext}
                </CodeBlockContent>
              </CodeBlock>
            )}

            {parsed.frames.length > 0 && (
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="w-fit"
                  onClick={() => setShowRaw((prev) => !prev)}
                >
                  {showRaw ? "Hide raw traceback" : "View raw traceback"}
                </Button>
                {showRaw && (
                  <CodeBlock variant="destructive" size="sm">
                    <CodeBlockHeader>
                      <CodeBlockTitle>Raw Traceback</CodeBlockTitle>
                      <CodeBlockActions>
                        <CodeBlockCopyButton value={error} />
                      </CodeBlockActions>
                    </CodeBlockHeader>
                    <CodeBlockContent wrap lineNumbers>
                      {error.split("\n").map((line, i) => (
                        <CodeBlockLine key={i} variant="removed">
                          {line}
                        </CodeBlockLine>
                      ))}
                    </CodeBlockContent>
                  </CodeBlock>
                )}
              </div>
            )}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
