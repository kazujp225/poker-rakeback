export const RATE_CURRENCIES = [
  { countryName: "フィリピン", code: "PHP" },
  { countryName: "ベトナム", code: "VND" },
  { countryName: "中国", code: "CNY" },
  { countryName: "台湾", code: "TWD" },
  { countryName: "日本", code: "JPY" },
  { countryName: "韓国", code: "KRW" },
] as const;

export const RATE_CURRENCY_CODES = ["PHP", "VND", "CNY", "TWD", "JPY", "KRW"] as const;

export type RateCurrencyCode = (typeof RATE_CURRENCY_CODES)[number];

export function isRateCurrencyCode(value: string): value is RateCurrencyCode {
  return RATE_CURRENCY_CODES.some((code) => code === value);
}
