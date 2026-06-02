import { INK, PINK, headingEn } from "@/lib/theme";

export function BrandMark() {
  return (
    <>
      <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
        POKER RAKEBACK
      </div>
      <div
        style={{
          ...headingEn,
          color: INK,
          fontSize: 20,
          overflow: "visible",
          whiteSpace: "nowrap",
        }}
      >
        banana.
      </div>
    </>
  );
}
