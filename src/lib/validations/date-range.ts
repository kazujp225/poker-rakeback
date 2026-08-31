import { z } from "zod";

/**
 * ISO日付（YYYY-MM-DD）の検証。
 *
 * 正規表現だけだと 2026-02-30 のような実在しない日付を通してしまう。
 * 期間の上限も併せて検証し、後付けで対象期間を無制限に広げられないようにする。
 */
export const MAX_CAMPAIGN_DAYS = 90;

export function isRealIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const zIsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 形式で入力してください")
  .refine(isRealIsoDate, "実在しない日付です");

export function daysBetween(startDate: string, endDate: string): number {
  return Math.round(
    (Date.parse(`${endDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) /
      86_400_000,
  );
}

/** 開始 <= 終了 かつ 期間が上限以内であることを検証する。 */
export function validateDateRange(
  startDate: string,
  endDate: string,
  maxDays = MAX_CAMPAIGN_DAYS,
): string | null {
  if (!isRealIsoDate(startDate) || !isRealIsoDate(endDate)) {
    return "実在しない日付です";
  }
  if (startDate > endDate) return "開始日は終了日以前にしてください";
  if (daysBetween(startDate, endDate) > maxDays) {
    return `期間は最大${maxDays}日です`;
  }
  return null;
}
