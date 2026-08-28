/** PostgreSQL の date 値を画面/API向けの YYYY-MM-DD 文字列へ変換する。 */
export function toDateOnlyString(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}
