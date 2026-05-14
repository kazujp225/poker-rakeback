"use client";

import { PINK, YELLOW } from "@/lib/theme";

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
    { top: 6, left: 66 },   // 1
    { top: 30, left: 95 },  // 2
    { top: 65, left: 95 },  // 3
    { top: 92, left: 78 },  // 4
    { top: 92, left: 56 },  // 5
    { top: 92, left: 34 },  // 6
    { top: 65, left: 5 },   // 7 (was missing in old, added for 10)
    { top: 92, left: 12 },  // re-sort below
    { top: 30, left: 5 },   // 9
    { top: 6, left: 34 },   // 10
  ],
};

// For 10 seats, recalculate properly
SEAT_LAYOUTS[10] = [
  { top: 6, left: 66 },   // 1
  { top: 30, left: 95 },  // 2
  { top: 65, left: 95 },  // 3
  { top: 92, left: 76 },  // 4
  { top: 92, left: 56 },  // 5
  { top: 92, left: 36 },  // 6
  { top: 65, left: 5 },   // 7
  { top: 30, left: 5 },   // 8
  { top: 6, left: 20 },   // 9 (was wrong)
  { top: 6, left: 44 },   // actually 10 should be between 9 and dealer
];

// Fix 10: dealer top-center, 1=right of dealer, clockwise
SEAT_LAYOUTS[10] = [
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
];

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
}: {
  seatCount: number;
  seats?: SeatInfo[];
  selectedSeat?: number | null;
  onSelect?: (seatNo: number) => void;
}) {
  const positions = getPositions(seatCount);

  const seatList: SeatInfo[] = seats ??
    Array.from({ length: seatCount }, (_, i) => ({
      seatNo: i + 1,
      status: "empty" as const,
    }));

  return (
    <div className="relative mx-auto w-full" style={{ maxWidth: 480, aspectRatio: "16 / 10" }}>
      {/* Dealer (top-center, outside table) */}
      <div
        className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center rounded-full border-2"
        style={{
          top: "1%",
          width: 32,
          height: 32,
          borderColor: YELLOW,
          background: "rgba(255,200,0,0.15)",
          color: YELLOW,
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
          borderColor: "rgba(255,255,255,0.10)",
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
        let border = "rgba(255,255,255,0.1)";
        let fg = "rgba(255,255,255,0.5)";

        if (isSelected) {
          bg = PINK;
          border = PINK;
          fg = "#FFF8F6";
        } else if (status === "active") {
          bg = "rgba(59,130,246,0.2)";
          border = "rgba(59,130,246,0.6)";
          fg = "#93c5fd";
        } else if (status === "on_break") {
          bg = "rgba(255,255,255,0.05)";
          border = "rgba(255,255,255,0.15)";
          fg = "rgba(255,255,255,0.4)";
        }

        const clickable = onSelect && (!isOccupied || isSelected);

        return (
          <button
            key={n}
            type="button"
            onClick={() => clickable && onSelect?.(n)}
            disabled={!clickable}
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
              <span className="text-[7px] font-bold leading-none mt-0.5 truncate max-w-[36px]">
                {seat.playerName}
              </span>
            )}
            {status === "on_break" && !seat?.playerName && (
              <span className="text-[6px] leading-none mt-0.5">休憩</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
