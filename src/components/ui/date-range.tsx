import type { ReactNode } from "react";

/**
 * 表の中の期間表示。1行に並べると狭い列で隣のステータス等に食い込むため、
 * 開始日と「〜 終了日」を2行に分け、各行は日付の途中で折り返さない。
 */
export function DateRange({ start, end }: { start: ReactNode; end: ReactNode }) {
  return (
    <span data-date-range className="inline-flex flex-col leading-snug tabular-nums">
      <span className="whitespace-nowrap">{start}</span>
      <span className="whitespace-nowrap">〜 {end}</span>
    </span>
  );
}
