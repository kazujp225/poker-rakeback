import {
  ACCENT,
  DARK,
  INK,
  SEMANTIC_TONE_STYLES,
  STATUS_SEMANTICS,
  SURFACE_MUTED,
} from "@/lib/theme";
import type { CSSProperties } from "react";

const DEFAULT_STYLE = { bg: "rgba(var(--overlay-rgb),0.05)", fg: INK } as const;

const LEGACY_STATUS_STYLES: Readonly<Record<string, { bg: string; fg: string }>> = {
  applied: { bg: "#00963c", fg: "#fff" },
  pending: { bg: SURFACE_MUTED, fg: INK },
  // 黄色(var(--accent))に白文字はコントラスト1.53で読めないため黒系にする
  approved: { bg: ACCENT, fg: DARK },
  rejected: { bg: "#c4233b", fg: "#fff" },
  requested: { bg: SURFACE_MUTED, fg: INK },
  completed: { bg: "#00963c", fg: "#fff" },
  cancelled: { bg: "rgba(var(--overlay-rgb),0.05)", fg: INK },
};

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const entry = STATUS_SEMANTICS[status] ?? { text: status, tone: "neutral" as const };
  const displayText = label ?? entry.text;
  const legacyStyle = LEGACY_STATUS_STYLES[status] ?? DEFAULT_STYLE;
  const semanticStyle = SEMANTIC_TONE_STYLES[entry.tone];
  return (
    <span
      className="ui-status-pill inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      data-tone={entry.tone}
      style={{
        background: legacyStyle.bg,
        color: legacyStyle.fg,
        "--semantic-background": semanticStyle.backgroundColor,
        "--semantic-color": semanticStyle.color,
        "--semantic-border": semanticStyle.borderColor,
      } as CSSProperties}
    >
      {displayText}
    </span>
  );
}
