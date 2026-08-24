// 店舗カード/店舗ページ共通の表示ヘルパー（純粋関数・クライアント利用可）

// 国コード(ISO alpha-2) → 国旗絵文字
export function flagEmoji(code: string): string {
  if (!code || code.length !== 2) return "";
  return [...code.toUpperCase()]
    .map((c) => String.fromCodePoint(127397 + c.charCodeAt(0)))
    .join("");
}

// 店舗名からプリセット画像を割り当て（未対応はnull＝グラデーション表示）
export function roomPresetImage(name: string): string | null {
  const n = name.toLowerCase();
  if (n.includes("solaire")) return "/promo/casino-solaire.png";
  if (n.includes("metro")) return "/promo/casino-metro-card.png";
  if (n.includes("resorts world")) return "/promo/casino-resorts-world.png";
  if (n.includes("resort") || n.includes("world") || n.includes("newport")) return "/promo/newport-resort.jpeg";
  if (n.includes("paradise")) return "/promo/casino-paradise.png";
  return null;
}

// 店舗名からイニシャル（バッジ用）
export function roomInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}
