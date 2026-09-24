// テーブルの小窓で自由に書いたレート名（例: 25/50, 1,000/2,000, 1/2 NL）から、
// 新しく作るレートの金額を決める。「/」の右側の数字（大きい方のブラインド）を使う。
// 数字が読めない名前は null を返し、金額0のレートを作らない。
export function amountFromRateLabel(label: string): number | null {
  const match = label.match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/);
  if (!match) return null;
  const amount = Number(match[2].replace(/,/g, ""));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}
