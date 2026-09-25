/**
 * 店舗タイムゾーンでの日付境界計算。
 *
 * プロモ期間・キャンペーン期間・達成報酬の集計は「店舗のローカル日付」で
 * 判定する。UTC や +09:00 固定で計算すると、Asia/Manila(+08:00) の
 * 00:00-08:00 に開始したセッションが1日ずれて判定される。
 */

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

// Country.timezone は自由文字列のため、不正な IANA 名で
// Intl が RangeError を投げてトランザクションごと落ちるのを防ぐ。
export const FALLBACK_TIMEZONE = "Asia/Tokyo";

function createFormatter(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

function getDateFormatter(timezone: string) {
  let formatter = dateFormatters.get(timezone);
  if (!formatter) {
    try {
      formatter = createFormatter(timezone);
    } catch {
      console.error("[zoned-date] invalid timezone", timezone);
      formatter = createFormatter(FALLBACK_TIMEZONE);
    }
    dateFormatters.set(timezone, formatter);
  }
  return formatter;
}

export function localParts(timestampMs: number, timezone: string) {
  const values: Record<string, number> = {};
  for (const part of getDateFormatter(timezone).formatToParts(new Date(timestampMs))) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

/** 店舗ローカルの YYYY-MM-DD を返す。 */
export function dateKey(timestampMs: number, timezone: string) {
  const parts = localParts(timestampMs, timezone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

/** YYYY-MM-DD に日数を足した YYYY-MM-DD を返す。 */
export function addDays(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

/** YYYY-MM-DD に月数を足した YYYY-MM-DD を返す。月末日が無い月は翌月へ繰り越す（1/31 + 1か月 = 3/3 など）。 */
export function addMonths(value: string, months: number) {
  const [year, month, day] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, day));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

const midnightCache = new Map<string, number>();

/** 店舗ローカル日付の 00:00 を UTC ミリ秒で返す。 */
export function zonedMidnightUtc(value: string, timezone: string) {
  const cacheKey = `${value}|${timezone}`;
  const cached = midnightCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const [year, month, day] = value.split("-").map(Number);
  const desiredAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let candidate = desiredAsUtc;

  // 対応国はDSTなしだが、IANA timezoneとして安全に変換できるよう反復補正する。
  for (let index = 0; index < 3; index += 1) {
    const parts = localParts(candidate, timezone);
    const representedAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    candidate += desiredAsUtc - representedAsUtc;
  }

  midnightCache.set(cacheKey, candidate);
  return candidate;
}

/** date 型（DateTime | null）を YYYY-MM-DD 文字列へ。未設定は空文字。 */
export function toDateOnlyString(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}
