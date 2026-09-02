import { cn } from "@/lib/cn";
import type { CSSProperties } from "react";
import {
  SEMANTIC_TONE_STYLES,
  type SemanticTone,
} from "@/lib/theme";

export type StatusTone = SemanticTone;

const legacyTones: Record<StatusTone, string> = {
  neutral: "bg-[color:var(--surface-4)] text-[color:var(--ink-3)]",
  info: "bg-[color:var(--tone-info-bg)] text-[color:var(--info-ink)]",
  success: "bg-[#dff5e6] text-[#00772f]",
  warning: "bg-[#f0f0f0] text-[#555555]",
  danger: "bg-[#fbe0e4] text-[#a51826]",
};

export function StatusTag({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "ui-status-tag inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-[1px] px-2 text-[12px] font-bold leading-none",
        legacyTones[tone],
        className
      )}
      data-tone={tone}
      style={{
        "--semantic-background": SEMANTIC_TONE_STYLES[tone].backgroundColor,
        "--semantic-color": SEMANTIC_TONE_STYLES[tone].color,
        "--semantic-border": SEMANTIC_TONE_STYLES[tone].borderColor,
      } as CSSProperties}
    >
      {children}
    </span>
  );
}
