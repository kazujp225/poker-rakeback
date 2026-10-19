export const MAX_VISIT_DAYS = 90;

export function isRealVisitDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function validateVisitExtension(start: string, currentEnd: string, requestedEnd: string, today: string): string | null {
  if (![start, currentEnd, requestedEnd].every(isRealVisitDate)) return "延長後の終了日を確認してください";
  if (requestedEnd <= currentEnd) return "現在の終了日より後の日付を指定してください";
  if (requestedEnd < today) return "延長後の終了日は今日以降を指定してください";
  const days = (Date.parse(`${requestedEnd}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  if (days > MAX_VISIT_DAYS) return `訪問期間は延長後も最大${MAX_VISIT_DAYS}日です`;
  return null;
}
