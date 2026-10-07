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

/**
 * トップページ記事の表示枠。掲載先の一覧は種別で決まり（ニュース→海外ポーカーニュース、
 * 特集→特集欄）、注目ニュースは種別と独立したフラグとして表示枠に持たせる。
 * ponytail: 注目フラグを表示枠で表しているため枠の値は3つだけ。記事が他の枠にも
 * 同時に載る必要が出たら content_items に isFeatured 列を足して分離する。
 */
export const TOP_ARTICLE_PLACEMENTS = ["latest_news", "features_guides", FEATURED_NEWS_KEY]

export function articlePlacement(kind: "news" | "feature", featured: boolean): string {
  if (featured) return FEATURED_NEWS_KEY
  return kind === "feature" ? "features_guides" : "latest_news"
}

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

/**
 * 大会の金額表記（Main Event 参加費 / 保証賞金）。
 * 管理画面では自由入力のため "PHP 55,000" のような整形済みと "5500" のような生値が
 * 混在する。桁区切りの無い5桁以上の数字だけを整形し、通貨や "GTD" などの前後の表記は
 * そのまま残す（通貨が無い場合も勝手に補わない）。4桁は "2026 WSOP" のような年号が
 * 大半なので触らない。桁数に上限が無いので Number を経由せず文字列のまま区切る。
 */
export function formatTournamentAmount(value: string): string
export function formatTournamentAmount(value: string | null): string | null
export function formatTournamentAmount(value: string | null): string | null {
  if (!value) return value
  return value.replace(/(?<![\d,.])\d{5,}(?![\d,.])/g, (digits) =>
    digits.replace(/\B(?=(\d{3})+(?!\d))/g, ","),
  )
}

export function tournamentLocation(item: Pick<TournamentItem, "countryName" | "cityName">) {
  return item.cityName ? `${item.countryName}・${item.cityName}` : item.countryName
}

type FeaturedCandidate = {
  id: string
  kind: string
  placement: string
  /** 公開日（YYYY-MM-DD）。無ければ作成日を使う */
  publishedAt?: string | null
  displayStart?: string | null
  createdAt?: string | null
}

function publishedDate(item: FeaturedCandidate): string {
  return item.publishedAt || item.displayStart || item.createdAt?.slice(0, 10) || ""
}

/**
 * 「注目ニュース」に出す記事を選ぶ（トップページとプレイヤーのホームで共通）。
 * 管理画面で「注目ニュースにも表示する」にチェックした記事（ニュース・特集）のうち公開日が新しいもの。
 * 1件も無ければ最新のニュース。特典（promo）や広告は対象にしない。
 * rest は注目ニュース以外のニュース・特集を公開日の新しい順に並べたもの。
 */
export function pickFeaturedNews<T extends FeaturedCandidate>(items: readonly T[]): { featured: T | null; rest: T[] } {
  const articles = items
    .filter((item) => item.kind === "news" || item.kind === "feature")
    .sort((a, b) => publishedDate(b).localeCompare(publishedDate(a)))
  const featured =
    articles.find((item) => item.placement === FEATURED_NEWS_KEY) ??
    articles.find((item) => item.kind === "news") ??
    null
  return { featured, rest: articles.filter((item) => item.id !== featured?.id) }
}
