import {
  SEMANTIC_TONE_STYLES,
  STATUS_SEMANTICS,
} from "@/lib/theme";

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const entry = STATUS_SEMANTICS[status] ?? { text: status, tone: "neutral" as const };
  const displayText = label ?? entry.text;
  return (
    <span
      className="ui-status-pill inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      data-tone={entry.tone}
      style={SEMANTIC_TONE_STYLES[entry.tone]}
    >
      {displayText}
    </span>
  );
}
