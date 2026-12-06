"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import type { ToolApprovalPrompt } from "@/lib/types"
import {
  CheckCircle2Icon,
  ShieldAlertIcon,
  ShieldXIcon,
  TerminalIcon,
} from "lucide-react"

interface ConfirmationCardProps {
  approval: ToolApprovalPrompt
  onApprove: () => void
  onDeny: () => void
  onReset?: () => void
}

export function ConfirmationCard({
  approval,
  onApprove,
  onDeny,
  onReset,
}: ConfirmationCardProps) {
  if (approval.status === "approved") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/5 px-3 py-2">
        <Trace>
          <TraceLine>
            <TraceIcon>
              <CheckCircle2Icon className="text-emerald-600 dark:text-emerald-400" />
            </TraceIcon>
            <TraceTitle>
              {approval.approvedText ??
                `Approved ${approval.toolName} execution`}
            </TraceTitle>
          </TraceLine>
        </Trace>
        {onReset && (
          <Button type="button" variant="ghost" size="xs" onClick={onReset}>
            Reset
          </Button>
        )}
      </div>
    )
  }

  if (approval.status === "denied") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
        <Trace>
          <TraceLine status="error">
            <TraceIcon>
              <ShieldXIcon />
            </TraceIcon>
            <TraceTitle>
              {approval.deniedText ?? `Denied ${approval.toolName} execution`}
            </TraceTitle>
          </TraceLine>
        </Trace>
        {onReset && (
          <Button type="button" variant="ghost" size="xs" onClick={onReset}>
            Reset
          </Button>
        )}
      </div>
    )
  }

  return (
    <Item
      variant="outline"
      size="sm"
      className="items-start border-amber-500/40 bg-amber-500/5"
    >
      <ItemMedia
        variant="icon"
        className="border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
      >
        <ShieldAlertIcon />
      </ItemMedia>
      <ItemContent className="gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ItemTitle>Tool Approval Required: {approval.toolName}</ItemTitle>
          <Badge
            variant="outline"
            className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
          >
            Read-only guardrail
          </Badge>
        </div>
        <ItemDescription className="line-clamp-none">
          {approval.description}
        </ItemDescription>
        <CodeBlock size="sm" className="mt-1">
          <CodeBlockHeader>
            <CodeBlockTitle>
              <TerminalIcon />
              <span>Pending Command</span>
            </CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={approval.command} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent wrap>{approval.command}</CodeBlockContent>
        </CodeBlock>
      </ItemContent>
      <ItemActions className="shrink-0 self-end sm:self-center">
        <Button type="button" variant="outline" size="sm" onClick={onDeny}>
          Deny
        </Button>
        <Button type="button" variant="default" size="sm" onClick={onApprove}>
          Approve
        </Button>
      </ItemActions>
    </Item>
  )
}
