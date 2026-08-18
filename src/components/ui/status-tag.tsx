import { cn } from "@/lib/cn";
import {
  SEMANTIC_TONE_STYLES,
  type SemanticTone,
} from "@/lib/theme";

export type StatusTone = SemanticTone;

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
        "ui-status-tag inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-[1px] border px-2 text-[12px] font-bold leading-none",
        className
      )}
      data-tone={tone}
      style={SEMANTIC_TONE_STYLES[tone]}
    >
      {children}
    </span>
  );
}
