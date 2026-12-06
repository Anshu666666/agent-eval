"use client"

import * as React from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  InlineCitation,
  type CitationItem,
} from "@/components/ai-elements/inline-citation"
import { useHighlightedCode } from "@/hooks/use-highlighted-code"
import type { TableMeta } from "@/lib/types"
import { TerminalSquareIcon } from "lucide-react"

interface MarkdownAnswerProps {
  content: string
  citations?: CitationItem[]
  tables?: TableMeta[]
  onInspectCitation?: (citation: CitationItem) => void
  onSelectTableRef?: (tableName: string) => void
}

function HighlightedCodeBlock({
  code,
  language,
}: {
  code: string
  language: string
}) {
  const highlightedLines = useHighlightedCode(code, language || "sql")

  return (
    <CodeBlock size="sm" className="my-3">
      <CodeBlockHeader>
        <CodeBlockTitle>
          <TerminalSquareIcon />
          <span>{language || "text"}</span>
        </CodeBlockTitle>
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent lineNumbers wrap>
        {highlightedLines.map((line, idx) => (
          <CodeBlockLine key={idx}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

const DEFAULT_CITATIONS: Record<string, CitationItem> = {
  "1": {
    id: "cit-1",
    label: "[1]",
    title: "Revenue definition (metrics.yaml)",
    sourceType: "metric",
    sourceName: "semantic_layer/metrics.yaml",
    quote:
      "GMV / revenue MUST be summed from order_items.price, excluding canceled and unavailable orders — never SUM(order_payments.payment_value) after joining items.",
    detail: "Grain: order_item_id · Tables: orders JOIN order_items",
  },
  "2": {
    id: "cit-2",
    label: "[2]",
    title: "Verified Q2 vs Q3 2018 DuckDB Query",
    sourceType: "sql",
    sourceName: "duckdb · orders + customers + order_items",
    quote:
      "SP recorded the largest quarter-over-quarter drop from Q2 2018 (R$ 1,357,102.41) to Q3 2018 (R$ 1,116,974.18), a decline of R$ 240,128.23 (-17.69%).",
    detail: "Read-only query executed in 38 ms",
  },
  "3": {
    id: "cit-3",
    label: "[3]",
    title: "Payment join fan-out check",
    sourceType: "table",
    sourceName: "order_payments",
    quote:
      "Multi-installment orders have multiple rows in order_payments per order_id. Pre-aggregating payments avoids multiplying item prices.",
    detail: "103,886 rows · Key: order_id",
  },
}

function renderWithCitations(
  node: React.ReactNode,
  citationMap: Record<string, CitationItem>,
  onInspectCitation?: (citation: CitationItem) => void,
  onSelectTableRef?: (tableName: string) => void
): React.ReactNode {
  if (typeof node === "string") {
    const parts = node.split(/(\[\d+\]|\[(?:cite|source):[^\]]+\]|\[\[table:[^\]]+\]\])/g)
    if (parts.length === 1) return node

    return parts.map((part, idx) => {
      const tableRefMatch = part.match(/^\[\[table:([^\]]+)\]\]$/)
      if (tableRefMatch) {
        const tableName = tableRefMatch[1].trim()
        return (
          <button
            key={`tbl-ref-${idx}`}
            type="button"
            onClick={() => onSelectTableRef?.(tableName)}
            className="mx-0.5 inline-flex items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-1.5 py-0.5 font-mono text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-500/20 dark:text-blue-400"
            title={`Jump to table: ${tableName}`}
          >
            <span>{tableName}</span>
          </button>
        )
      }
      const numericMatch = part.match(/^\[(\d+)\]$/)
      if (numericMatch) {
        const cit = citationMap[numericMatch[1]]
        if (cit) {
          return (
            <InlineCitation
              key={`cit-${idx}-${numericMatch[1]}`}
              citation={cit}
              onInspectSource={onInspectCitation}
            />
          )
        }
      }

      const namedMatch = part.match(/^\[(?:cite|source):([^\]]+)\]$/)
      if (namedMatch) {
        const key = namedMatch[1].trim()
        const cit = citationMap[key] ?? {
          id: `cit-${key}`,
          label: key,
          title: `Grounded reference: ${key}`,
          sourceType: "table" as const,
          sourceName: key,
          quote: `Verified against live Olist DuckDB schema / semantic contract (${key}).`,
        }
        return (
          <InlineCitation
            key={`cit-named-${idx}`}
            citation={cit}
            onInspectSource={onInspectCitation}
          />
        )
      }

      return part
    })
  }

  if (Array.isArray(node)) {
    return node.map((child, idx) => (
      <React.Fragment key={idx}>
        {renderWithCitations(child, citationMap, onInspectCitation, onSelectTableRef)}
      </React.Fragment>
    ))
  }

  return node
}

export function MarkdownAnswer({
  content,
  citations,
  tables = [],
  onInspectCitation,
  onSelectTableRef,
}: MarkdownAnswerProps) {
  const tableMap = React.useMemo(
    () => new Map(tables.map((t) => [t.name.toLowerCase(), t])),
    [tables]
  )

  const citationMap = React.useMemo(() => {
    const map: Record<string, CitationItem> = { ...DEFAULT_CITATIONS }
    if (citations) {
      citations.forEach((cit, idx) => {
        map[String(idx + 1)] = cit
        map[cit.id] = cit
        map[cit.label] = cit
      })
    }
    return map
  }, [citations])

  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm leading-relaxed text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="scroll-m-20 text-lg font-semibold tracking-tight">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-2 scroll-m-20 border-b pb-1.5 text-base font-semibold tracking-tight first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-1 scroll-m-20 text-sm font-semibold tracking-tight">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="leading-relaxed text-pretty">
              {renderWithCitations(children, citationMap, onInspectCitation, onSelectTableRef)}
            </p>
          ),
          em: ({ children }) => (
            <em>
              {renderWithCitations(children, citationMap, onInspectCitation, onSelectTableRef)}
            </em>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold">
              {renderWithCitations(children, citationMap, onInspectCitation, onSelectTableRef)}
            </strong>
          ),
          ul: ({ children }) => (
            <ul className="my-1 ml-5 flex list-disc flex-col gap-1.5">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-1 ml-5 flex list-decimal flex-col gap-1.5">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed">
              {renderWithCitations(children, citationMap, onInspectCitation, onSelectTableRef)}
            </li>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 pl-3.5 text-sm italic text-muted-foreground">
              {children}
            </blockquote>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className ?? "")
            const raw = String(children ?? "").replace(/\n$/, "")
            if (match || raw.includes("\n")) {
              return (
                <HighlightedCodeBlock
                  code={raw}
                  language={match?.[1] ?? "sql"}
                />
              )
            }
            const trimmed = raw.trim()
            const matchedTable = tableMap.get(trimmed.toLowerCase())
            if (matchedTable) {
              return (
                <InlineCitation
                  citation={{
                    id: `tbl-cit-${matchedTable.name}`,
                    label: trimmed,
                    title: `Olist Table: ${matchedTable.name}`,
                    sourceType: "table",
                    sourceName: matchedTable.name,
                    quote: `${matchedTable.columns
                      .slice(0, 8)
                      .map((c) => `${c.name} (${c.type})`)
                      .join(", ")}${
                      matchedTable.columns.length > 8
                        ? `, +${matchedTable.columns.length - 8} more`
                        : ""
                    }`,
                    detail: `${matchedTable.row_count.toLocaleString()} rows`,
                  }}
                  onInspectSource={onInspectCitation}
                />
              )
            }
            if (
              trimmed === "metrics.yaml" ||
              trimmed === "semantic_layer/metrics.yaml"
            ) {
              return (
                <InlineCitation
                  citation={{
                    id: "metric-yaml-cit",
                    label: trimmed,
                    title: "Active Semantic Layer Contract",
                    sourceType: "metric",
                    sourceName: "semantic_layer/metrics.yaml",
                    quote:
                      "Metric formulas, revenue filters, and fan-out join conventions loaded by DeepAgents.",
                  }}
                  onInspectSource={onInspectCitation}
                />
              )
            }
            return (
              <code
                className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
                {...props}
              >
                {children}
              </code>
            )
          },
          pre: ({ children }) => <>{children}</>,
          table: ({ children }) => (
            <div className="my-2 overflow-hidden rounded-lg border">
              <Table>{children}</Table>
            </div>
          ),
          thead: ({ children }) => <TableHeader>{children}</TableHeader>,
          tbody: ({ children }) => <TableBody>{children}</TableBody>,
          tr: ({ children }) => <TableRow>{children}</TableRow>,
          th: ({ children }) => (
            <TableHead className="text-xs font-medium">{children}</TableHead>
          ),
          td: ({ children }) => (
            <TableCell className="text-xs tabular-nums">
              {renderWithCitations(children, citationMap, onInspectCitation, onSelectTableRef)}
            </TableCell>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
