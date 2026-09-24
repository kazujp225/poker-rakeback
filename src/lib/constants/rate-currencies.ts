// currencyName は画面に出す通貨名。stakePresets はその通貨でよく使うポーカーのレート（ブラインド）で、
// レート追加・編集の小窓でボタンから選べる。
export const RATE_CURRENCIES = [
  { countryName: "フィリピン", currencyName: "フィリピンペソ", code: "PHP", stakePresets: ["25/50", "50/100", "100/200", "200/400", "500/1000"] },
  { countryName: "ベトナム", currencyName: "ベトナムドン", code: "VND", stakePresets: [] },
  { countryName: "中国", currencyName: "人民元", code: "CNY", stakePresets: [] },
  { countryName: "台湾", currencyName: "台湾ドル", code: "TWD", stakePresets: ["50/100", "100/200", "200/400", "500/1000", "1000/2000"] },
  { countryName: "日本", currencyName: "日本円", code: "JPY", stakePresets: [] },
  { countryName: "韓国", currencyName: "韓国ウォン", code: "KRW", stakePresets: [] },
] as const;

export const RATE_CURRENCY_CODES = ["PHP", "VND", "CNY", "TWD", "JPY", "KRW"] as const;

export type RateCurrencyCode = (typeof RATE_CURRENCY_CODES)[number];

export function isRateCurrencyCode(value: string): value is RateCurrencyCode {
  return RATE_CURRENCY_CODES.some((code) => code === value);
}

// 「フィリピンペソ（PHP）」の形。未知の通貨コードはそのまま返す。
export function rateCurrencyLabel(code: string): string {
  const currency = RATE_CURRENCIES.find((item) => item.code === code);
  return currency ? `${currency.currencyName}（${currency.code}）` : code;
}

export function rateStakePresets(code: string): readonly string[] {
  return RATE_CURRENCIES.find((item) => item.code === code)?.stakePresets ?? [];
}
