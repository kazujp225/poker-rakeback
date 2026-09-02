import { cn } from "@/lib/cn";
import type { CSSProperties } from "react";
import {
  SEMANTIC_TONE_STYLES,
  type SemanticTone,
} from "@/lib/theme";

type Tone = Exclude<SemanticTone, "neutral">;

const legacyTones: Record<Tone, string> = {
  info: "bg-[color:var(--tone-info-bg)] border-[#3B72E8] text-[color:var(--info-ink)]",
  success: "bg-[#1A3A2A] border-[#00963c] text-[#4ADE80]",
  warning: "bg-[color:var(--surface-5)] border-[color:var(--line-strong)] text-[color:var(--ink-3)]",
  danger: "bg-[#3A1A1E] border-[#dc1e32] text-[#FCA5A5]",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Tone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      aria-live={tone === "danger" ? "assertive" : "polite"}
      aria-atomic="true"
      data-tone={tone}
      className={cn(
        "ui-alert rounded-[2px] border-l-[3px] p-3 text-[14px]",
        legacyTones[tone],
        className
      )}
      style={{
        "--semantic-background": SEMANTIC_TONE_STYLES[tone].backgroundColor,
        "--semantic-color": SEMANTIC_TONE_STYLES[tone].color,
        "--semantic-border": SEMANTIC_TONE_STYLES[tone].borderColor,
      } as CSSProperties}
    >
      {title && <p className="font-bold mb-1">{title}</p>}
      <div>{children}</div>
    </div>
  );
}
