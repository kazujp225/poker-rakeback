"use client";

import { ACCENT, DARK, SURFACE_MUTED, TEXT_SECONDARY } from "@/lib/theme";

type SeatInfo = {
  seatNo: number;
  status: "active" | "on_break" | "empty";
  playerName?: string;
};

/**
 * Fixed seat positions for a horizontal poker table (top-down view).
 * Dealer at top-center, Seat 1 = dealer's right, clockwise.
 *
 * Layout (10-seat example):
 *
 *          10   [D]   1
 *        9               2
 *        8               3
 *          7    6    5    4
 */
const SEAT_LAYOUTS: Record<number, { top: number; left: number }[]> = {
  6: [
    { top: 8, left: 72 },   // 1: top-right
    { top: 50, left: 95 },  // 2: right
    { top: 88, left: 72 },  // 3: bottom-right
    { top: 88, left: 28 },  // 4: bottom-left
    { top: 50, left: 5 },   // 5: left
    { top: 8, left: 28 },   // 6: top-left
  ],
  8: [
    { top: 8, left: 68 },   // 1
    { top: 40, left: 95 },  // 2
    { top: 75, left: 95 },  // 3
    { top: 92, left: 68 },  // 4
    { top: 92, left: 32 },  // 5
    { top: 75, left: 5 },   // 6
    { top: 40, left: 5 },   // 7
    { top: 8, left: 32 },   // 8
  ],
  9: [
    { top: 6, left: 68 },   // 1: dealer right
    { top: 35, left: 95 },  // 2: right-upper
    { top: 68, left: 95 },  // 3: right-lower
    { top: 92, left: 76 },  // 4: bottom-right
    { top: 92, left: 50 },  // 5: bottom-center
    { top: 92, left: 24 },  // 6: bottom-left
    { top: 68, left: 5 },   // 7: left-lower
    { top: 35, left: 5 },   // 8: left-upper
    { top: 6, left: 32 },   // 9: dealer left
  ],
  10: [
    { top: 6, left: 67 },   // 1: top-right
    { top: 32, left: 95 },  // 2: right-upper
    { top: 68, left: 95 },  // 3: right-lower
    { top: 92, left: 78 },  // 4: bottom-right
    { top: 92, left: 56 },  // 5: bottom-center-right
    { top: 92, left: 34 },  // 6: bottom-center-left
    { top: 92, left: 12 },  // 7: bottom-left
    { top: 68, left: 5 },   // 8: left-lower
    { top: 32, left: 5 },   // 9: left-upper
    { top: 6, left: 33 },   // 10: top-left
  ],
};

function getPositions(count: number): { top: string; left: string }[] {
  const layout = SEAT_LAYOUTS[count];
  if (layout) {
    return layout.map((p) => ({ top: `${p.top}%`, left: `${p.left}%` }));
  }
  // Fallback: distribute evenly around ellipse
  const positions: { top: string; left: string }[] = [];
  const startAngle = -Math.PI / 2 + Math.PI / (count + 1);
  const arcSpan = 2 * Math.PI - (2 * Math.PI) / (count + 1);
  for (let i = 0; i < count; i++) {
    const angle = startAngle + (arcSpan * i) / (count - 1 || 1);
    const x = 50 + 44 * Math.cos(angle);
    const y = 50 + 40 * Math.sin(angle);
    positions.push({ top: `${y}%`, left: `${x}%` });
  }
  return positions;
}

export function SeatMap({
  seatCount,
  seats,
  selectedSeat,
  onSelect,
  breakLabel = "休憩",
  allowOccupied = false,
  maxWidth = 480,
}: {
  seatCount: number;
  seats?: SeatInfo[];
  selectedSeat?: number | null;
  onSelect?: (seatNo: number) => void;
  breakLabel?: string;
  /** trueにすると占有席もタップ可能（スタッフ管理画面用） */
  allowOccupied?: boolean;
  /** 座席図の最大幅。広い管理画面では大きく表示する */
  maxWidth?: number;
}) {
  const positions = getPositions(seatCount);

  const seatList: SeatInfo[] = seats ??
    Array.from({ length: seatCount }, (_, i) => ({
      seatNo: i + 1,
      status: "empty" as const,
    }));

  return (
    <div className="relative mx-auto w-full" style={{ maxWidth, aspectRatio: "16 / 10" }}>
      {/* Dealer (top-center, outside table) */}
      <div
        className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center rounded-full border-2"
        style={{
          top: "1%",
          width: 32,
          height: 32,
          borderColor: SURFACE_MUTED,
          background: "rgba(255,200,0,0.15)",
          color: TEXT_SECONDARY,
        }}
      >
        <span className="text-[10px] font-black">D</span>
      </div>

      {/* Table (horizontal oval) */}
      <div
        className="absolute rounded-[50%] border-2"
        style={{
          top: "20%",
          left: "18%",
          width: "64%",
          height: "60%",
          borderColor: "rgba(var(--overlay-rgb),0.10)",
          background: "rgba(22,101,52,0.22)",
        }}
      />

      {/* Player seats */}
      {positions.map((pos, i) => {
        const n = i + 1;
        const seat = seatList.find((s) => s.seatNo === n);
        const status = seat?.status ?? "empty";
        const isSelected = selectedSeat === n;
        const isOccupied = status !== "empty";

        let bg = "transparent";
        let border = "rgba(var(--overlay-rgb),0.1)";
        let fg = "var(--ink-4)";

        if (isSelected) {
          bg = ACCENT;
          border = ACCENT;
          fg = DARK;
        } else if (status === "active") {
          bg = "rgba(59,130,246,0.2)";
          border = "rgba(59,130,246,0.6)";
          fg = "var(--tone-info-ink)";
        } else if (status === "on_break") {
          bg = "rgba(239,68,68,0.2)";
          border = "rgba(239,68,68,0.6)";
          fg = "var(--danger-ink)";
        }

        const clickable = onSelect && (!isOccupied || isSelected || allowOccupied);
        // 状態を色だけで伝えないよう、読み上げ名に席番号・状態・在席者を入れる。
        const statusLabel = status === "active" ? "着席中" : status === "on_break" ? breakLabel : "空席";

        return (
          <button
            key={n}
            type="button"
            onClick={() => clickable && onSelect?.(n)}
            disabled={!clickable}
            aria-label={[`席${n}`, statusLabel, seat?.playerName].filter(Boolean).join(" ")}
            aria-pressed={onSelect ? isSelected : undefined}
            data-seat-no={n}
            data-seat-status={status}
            className="absolute flex flex-col items-center justify-center -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-all"
            style={{
              top: pos.top,
              left: pos.left,
              width: 42,
              height: 42,
              borderColor: border,
              background: bg,
              color: fg,
              cursor: clickable ? "pointer" : "default",
              opacity: isOccupied && !isSelected ? 0.85 : 1,
            }}
          >
            <span className="text-[13px] font-black leading-none">{n}</span>
            {seat?.playerName && (
              // 42pxの円にフルネームは読めないため先頭2文字だけ出す。フルネームは aria-label と title で伝える。
              <span className="text-[9px] font-bold leading-none mt-0.5" title={seat.playerName} translate="no">
                {Array.from(seat.playerName).slice(0, 2).join("")}
              </span>
            )}
            {status === "on_break" && !seat?.playerName && (
              <span className="text-[6px] leading-none mt-0.5">{breakLabel}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
