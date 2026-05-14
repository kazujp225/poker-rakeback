"use client";

import { PINK } from "@/lib/theme";

type SeatInfo = {
  seatNo: number;
  status: "active" | "on_break" | "empty";
  playerName?: string;
};

function seatPositions(count: number): { top: string; left: string }[] {
  const positions: { top: string; left: string }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
    const rx = 44;
    const ry = 42;
    const x = 50 + rx * Math.cos(angle);
    const y = 50 + ry * Math.sin(angle);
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
  const positions = seatPositions(seatCount);

  const seatList: SeatInfo[] = seats ??
    Array.from({ length: seatCount }, (_, i) => ({
      seatNo: i + 1,
      status: "empty" as const,
    }));

  return (
    <div className="relative mx-auto w-full" style={{ maxWidth: 400, aspectRatio: "4 / 3" }}>
      {/* Table (oval) */}
      <div
        className="absolute rounded-[50%] border-2"
        style={{
          top: "18%",
          left: "14%",
          width: "72%",
          height: "64%",
          borderColor: "rgba(255,255,255,0.12)",
          background: "rgba(22,101,52,0.25)",
        }}
      >
        <div
          className="absolute left-1/2 -translate-x-1/2 rounded-[4px] px-2 py-0.5 text-[8px] font-black tracking-[0.14em]"
          style={{ top: -1, background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.4)" }}
        >
          DEALER
        </div>
      </div>

      {/* Seats */}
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
              width: 46,
              height: 46,
              borderColor: border,
              background: bg,
              color: fg,
              cursor: clickable ? "pointer" : "default",
              opacity: isOccupied && !isSelected ? 0.85 : 1,
            }}
          >
            <span className="text-[13px] font-black leading-none">{n}</span>
            {seat?.playerName && (
              <span className="text-[7px] font-bold leading-none mt-0.5 truncate max-w-[40px]">
                {seat.playerName}
              </span>
            )}
            {status === "on_break" && !seat?.playerName && (
              <span className="text-[6px] leading-none mt-0.5">休憩</span>
            )}
          </button>
        );
      })}

      {/* Legend */}
      <div className="absolute bottom-0 left-0 right-0 flex items-center justify-center gap-4 text-[10px]" style={{ color: "rgba(255,255,255,0.5)" }}>
        {selectedSeat !== undefined && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: PINK }} />
            選択中
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: "rgba(59,130,246,0.6)" }} />
          着席中
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: "rgba(255,255,255,0.15)" }} />
          空席
        </span>
      </div>
    </div>
  );
}
