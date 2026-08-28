// ニュース/特集/大会の共有定義。
// "use server" ファイルは async 関数しか export できないため、型と定数はここに置く。

export type NewsCategory = {
  id: string
  key: string
  label: string
  sortOrder: number
  status: "active" | "archived"
}

export type NewsArticle = {
  id: string
  kind: "news" | "feature"
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  /** NewsCategory.key。未設定・削除済みなら null */
  category: string | null
  categoryLabel: string | null
  /** ContentSection.key。featured_news ならトップの大きい枠に固定 */
  placement: string
  /** 公開日（YYYY-MM-DD）。未設定なら作成日を使う */
  publishedAt: string
  sortOrder: number
  status: "draft" | "active" | "archived"
}

export type TournamentItem = {
  id: string
  name: string
  countryName: string
  cityName: string | null
  venueName: string | null
  startDate: string | null
  endDate: string | null
  mainEventBuyIn: string | null
  guaranteeText: string | null
  imageUrl: string | null
  detailUrl: string | null
  summary: string | null
  body: string | null
  sortOrder: number
  status: "draft" | "active" | "archived"
}

// マイグレーション適用前でも画面が壊れないためのフォールバック。
// 内容は 20260827000000_news_and_tournaments の初期投入と一致させる。
export const DEFAULT_NEWS_CATEGORIES: NewsCategory[] = [
  { id: "ncat_overseas_event", key: "overseas_event", label: "海外大会", sortOrder: 1, status: "active" },
  { id: "ncat_jp_player", key: "jp_player", label: "日本人プレイヤー", sortOrder: 2, status: "active" },
  { id: "ncat_philippines", key: "philippines", label: "フィリピン", sortOrder: 3, status: "active" },
  { id: "ncat_taiwan", key: "taiwan", label: "台湾", sortOrder: 4, status: "active" },
  { id: "ncat_korea", key: "korea", label: "韓国", sortOrder: 5, status: "active" },
  { id: "ncat_poker_room", key: "poker_room", label: "ポーカールーム", sortOrder: 6, status: "active" },
  { id: "ncat_poker_banana", key: "poker_banana", label: "Poker Banana", sortOrder: 7, status: "active" },
]

/** 一覧の絞り込みタブ「すべて」を表す値 */
export const ALL_CATEGORY_KEY = "all"

/** トップページの大きい枠に固定する表示枠のキー */
export const FEATURED_NEWS_KEY = "featured_news"

/** 記事画像が未設定のときに使う代替画像 */
export const NEWS_FALLBACK_IMAGE = "/images/poker_hero_bg.png"

export function formatPublishedDate(value: string) {
  return value.slice(0, 10).replace(/-/g, ".")
}

/** 開催期間の表示（例: 2026.09.01 〜 2026.09.14）。片方だけでも崩れないようにする。 */
export function formatTournamentPeriod(start: string | null, end: string | null) {
  if (!start && !end) return "日程調整中"
  if (start && end) return `${formatPublishedDate(start)} 〜 ${formatPublishedDate(end)}`
  return formatPublishedDate((start ?? end) as string)
}

export function tournamentLocation(item: Pick<TournamentItem, "countryName" | "cityName">) {
  return item.cityName ? `${item.countryName}・${item.cityName}` : item.countryName
}
