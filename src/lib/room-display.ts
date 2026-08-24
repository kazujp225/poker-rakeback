// 店舗カード/店舗ページ共通の表示ヘルパー（純粋関数・クライアント利用可）

// 国コード(ISO alpha-2) → 国旗絵文字
export function flagEmoji(code: string): string {
  if (!code || code.length !== 2) return "";
  return [...code.toUpperCase()]
    .map((c) => String.fromCodePoint(127397 + c.charCodeAt(0)))
    .join("");
}

// アプリ内のカジノ画像（キラキラした内観写真）
const CASINO_IMAGES = [
  "/promo/casino-golden-tiger.png",
  "/promo/casino-grand-hall.png",
  "/promo/casino-royale-roulette.png",
  "/promo/casino-solaire.png",
  "/promo/casino-metro-card.png",
  "/promo/casino-resorts-world.png",
  "/promo/casino-paradise.png",
  "/promo/newport-resort.jpeg",
];

// 店舗名から安定したハッシュ（同じ店舗は常に同じ画像になる）
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

// 店舗名からカジノ画像を割り当て（全店舗に必ず写真が入る）。
// 実在の有名店は専用画像を優先。それ以外は index があれば並び順で均等割当
// （隣同士が同じ画像にならない）、無ければ名前ハッシュで決定的に割り当てる。
export function roomPresetImage(name: string, index?: number): string {
  const n = name.toLowerCase();
  if (n.includes("solaire")) return "/promo/casino-solaire.png";
  if (n.includes("metro")) return "/promo/casino-metro-card.png";
  if (n.includes("resorts world")) return "/promo/casino-resorts-world.png";
  if (n.includes("newport") || n.includes("resort") || n.includes("world")) return "/promo/newport-resort.jpeg";
  if (n.includes("paradise")) return "/promo/casino-paradise.png";
  const i = typeof index === "number" ? index : hashString(name);
  return CASINO_IMAGES[i % CASINO_IMAGES.length];
}

// 店舗名からイニシャル（バッジ用）
export function roomInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}
