"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useTableCatalog,
  type TableCatalogEntry,
} from "@/components/ai-elements/sources-citations";
import { BookOpenIcon, DatabaseIcon, TerminalIcon } from "lucide-react";

function InlineTableCitation({
  label,
  meta,
}: {
  label: string;
  meta: TableCatalogEntry;
}) {
  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          <span className="inline-flex items-center gap-1 rounded bg-primary/15 border border-primary/30 px-1.5 py-0.5 font-mono text-xs text-primary cursor-pointer hover:bg-primary/25 transition-colors align-baseline">
            <DatabaseIcon className="size-2.5 shrink-0" />
            {label}
          </span>
        }
      />
      <HoverCardContent className="w-72 text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-semibold text-primary">{meta.name}</span>
          <Badge variant="secondary" className="text-[10px] tabular-nums">
            {meta.row_count.toLocaleString()} rows
          </Badge>
        </div>
        <p className="text-[11px] text-muted-foreground font-mono leading-relaxed">
          {meta.columns.slice(0, 10).map((c) => c.name).join(", ")}
          {meta.columns.length > 10 ? `, +${meta.columns.length - 10} more` : ""}
        </p>
      </HoverCardContent>
    </HoverCard>
  );
}

function InlineSemanticCitation({ label }: { label: string }) {
  return (
    <HoverCard>
      <HoverCardTrigger
        render={
          <span className="inline-flex items-center gap-1 rounded bg-secondary border border-border px-1.5 py-0.5 font-mono text-xs text-primary cursor-pointer hover:border-primary/50 transition-colors align-baseline">
            <BookOpenIcon className="size-2.5 shrink-0" />
            {label}
          </span>
        }
      />
      <HoverCardContent className="w-64 text-xs space-y-1">
        <div className="font-semibold text-foreground">Semantic Layer Citation</div>
        <p className="text-muted-foreground">
          Governed by <span className="font-mono text-primary">semantic_layer/metrics.yaml</span>.
        </p>
      </HoverCardContent>
    </HoverCard>
  );
}

export function MarkdownAnswer({ content }: { content: string }) {
  const catalog = useTableCatalog();
  const tableMap = new Map(catalog.map((t) => [t.name.toLowerCase(), t]));

  return (
    <div className="prose-sm max-w-full min-w-0 overflow-x-hidden text-sm leading-relaxed text-foreground space-y-3">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-lg font-semibold tracking-tight text-foreground mt-3 mb-1.5">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold tracking-tight text-foreground mt-3 mb-1.5">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-primary mt-2.5 mb-1">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="leading-relaxed text-foreground/95">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1 text-foreground/95">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1 text-foreground/95">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-foreground">{children}</strong>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-primary/50 pl-3 italic text-muted-foreground">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-2 rounded-lg border border-border overflow-x-auto bg-card/60">
              <Table>{children}</Table>
            </div>
          ),
          thead: ({ children }) => <TableHeader>{children}</TableHeader>,
          tbody: ({ children }) => <TableBody>{children}</TableBody>,
          tr: ({ children }) => <TableRow>{children}</TableRow>,
          th: ({ children }) => (
            <TableHead className="text-xs font-semibold text-foreground whitespace-nowrap">
              {children}
            </TableHead>
          ),
          td: ({ children }) => (
            <TableCell className="text-xs font-mono whitespace-nowrap">
              {children}
            </TableCell>
          ),
          code: ({ className, children }) => {
            const match = /language-(\w+)/.exec(className || "");
            const codeText = String(children).replace(/\n$/, "");
            const isBlock = Boolean(match) || codeText.includes("\n");
            if (!isBlock) {
              const trimmed = codeText.trim();
              const matchedTable = tableMap.get(trimmed.toLowerCase());
              if (matchedTable) {
                return <InlineTableCitation label={trimmed} meta={matchedTable} />;
              }
              if (trimmed === "metrics.yaml") {
                return <InlineSemanticCitation label={trimmed} />;
              }
              return (
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary">
                  {children}
                </code>
              );
            }
            return (
              <CodeBlock size="sm" className="my-2">
                <CodeBlockHeader>
                  <CodeBlockTitle>
                    <TerminalIcon className="inline size-3.5 mr-1" />
                    {match?.[1]?.toUpperCase() || "CODE"}
                  </CodeBlockTitle>
                  <CodeBlockActions>
                    <CodeBlockCopyButton value={codeText} />
                  </CodeBlockActions>
                </CodeBlockHeader>
                <CodeBlockContent className="px-3 py-2 font-mono text-xs overflow-x-auto whitespace-pre">
                  {codeText}
                </CodeBlockContent>
              </CodeBlock>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
