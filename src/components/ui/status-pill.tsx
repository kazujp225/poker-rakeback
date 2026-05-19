import { INK, PINK, SURFACE_MUTED } from "@/lib/theme";

const DEFAULT_STYLE = { bg: "rgba(255,255,255,0.05)", fg: INK } as const;

const STATUS_MAP: Readonly<Record<string, { text: string; bg: string; fg: string }>> = {
  applied: { text: "確定", bg: "#00963c", fg: "#fff" },
  pending: { text: "承認待ち", bg: SURFACE_MUTED, fg: INK },
  approved: { text: "承認済", bg: PINK, fg: "#fff" },
  rejected: { text: "却下", bg: "#c4233b", fg: "#fff" },
  requested: { text: "申請中", bg: SURFACE_MUTED, fg: INK },
  completed: { text: "完了", bg: "#00963c", fg: "#fff" },
  cancelled: { text: "取消", bg: "rgba(255,255,255,0.05)", fg: INK },
};

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const entry = STATUS_MAP[status] ?? { text: status, ...DEFAULT_STYLE };
  const displayText = label ?? entry.text;
  const bg = STATUS_MAP[status]?.bg ?? DEFAULT_STYLE.bg;
  const fg = STATUS_MAP[status]?.fg ?? DEFAULT_STYLE.fg;
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      style={{ background: bg, color: fg }}
    >
      {displayText}
    </span>
  );
}
