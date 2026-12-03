"use client";

import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FreeModel } from "@/lib/types";
import { BrainIcon, CpuIcon } from "lucide-react";

export const FALLBACK_MODELS: FreeModel[] = [
  { id: "nvidia/nemotron-3.5-lightning:free", label: "Nemotron 3.5 Lightning (Free)", provider: "NVIDIA" },
  { id: "nvidia/nemotron-3.5-super-vl:free", label: "Nemotron 3.5 Super VL (Free)", provider: "NVIDIA" },
  { id: "baidu/ernie-5.5-flash-preview:free", label: "ERNIE 5.5 Flash Preview (Free)", provider: "Baidu" },
];

export type EffortLevel = "fast" | "balanced" | "thorough";

function formatContextShort(ctx?: number | null): string | null {
  if (!ctx || ctx <= 0) return null;
  if (ctx >= 1_000_000) return `${(ctx / 1_000_000).toFixed(ctx % 1_000_000 === 0 ? 0 : 2)}M`;
  return `${Math.round(ctx / 1000)}k`;
}

export function ModelSelector({
  models,
  modelName,
  onModelChange,
  effort,
  onEffortChange,
  disabled,
}: {
  models: FreeModel[];
  modelName: string;
  onModelChange: (m: string) => void;
  effort: EffortLevel;
  onEffortChange: (e: EffortLevel) => void;
  disabled?: boolean;
}) {
  const list = models.length > 0 ? models : FALLBACK_MODELS;
  const current = list.find((m) => m.id === modelName);
  const currentLabel = current?.label || modelName;

  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
      <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
        <CpuIcon className="size-3.5 text-primary shrink-0" />
        <Select
          value={modelName}
          onValueChange={(v) => v && onModelChange(v)}
          disabled={disabled}
        >
          <SelectTrigger className="w-full sm:w-[220px] md:w-[260px] h-8 text-xs min-w-0">
            <SelectValue>{currentLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent className="min-w-[260px] sm:min-w-[310px] max-w-[92vw]">
            {list.map((m) => {
              const ctxShort = formatContextShort(m.context_length);
              return (
                <SelectItem key={m.id} value={m.id} className="text-xs pr-8">
                  <span className="flex items-center justify-between gap-3 w-full">
                    <span className="truncate">{m.label.replace(/\s*\(Free\)$/i, "")}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {ctxShort && (
                        <Badge variant="secondary" className="text-[9px] font-mono">
                          {ctxShort}
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[9px] font-mono">
                        {m.provider}
                      </Badge>
                    </span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-0">
        <BrainIcon className="size-3.5 text-primary shrink-0" />
        <Select
          value={effort}
          onValueChange={(v) => v && onEffortChange(v as EffortLevel)}
          disabled={disabled}
        >
          <SelectTrigger className="w-full sm:w-[175px] h-8 text-xs min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="balanced" className="text-xs">
              Balanced (Default)
            </SelectItem>
            <SelectItem value="thorough" className="text-xs">
              Thorough (With Critic)
            </SelectItem>
            <SelectItem value="fast" className="text-xs">
              Fast (Minimal Prompt)
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
