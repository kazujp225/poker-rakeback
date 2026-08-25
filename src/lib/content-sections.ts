// プレイヤーホーム/LPの表示枠（セクション）の共有定義。
// "use server" ファイルは async 関数しか export できないため、定数はここに置く。

export type ContentSection = {
  id: string
  key: string
  label: string
  eyebrow: string | null
  sortOrder: number
  isSystem: boolean
  status: "active" | "archived"
}

// 削除できない枠。top_hero はキービジュアル、other は行き場のないコンテンツの受け皿。
export const SYSTEM_SECTION_KEYS = ["top_hero", "other"] as const
export const FALLBACK_SECTION_KEY = "other"

// マイグレーション適用前でも画面が壊れないためのフォールバック。
// 内容は 20260825000000_content_sections の初期投入と一致させる。
export const DEFAULT_CONTENT_SECTIONS: ContentSection[] = [
  { id: "csec_top_hero", key: "top_hero", label: "最上部（ヒーロー）", eyebrow: "KEY VISUAL", sortOrder: 0, isSystem: true, status: "active" },
  { id: "csec_sponsor", key: "sponsor", label: "スポンサー広告枠", eyebrow: "AD SPACE", sortOrder: 1, isSystem: false, status: "active" },
  { id: "csec_topics", key: "topics", label: "トピックス", eyebrow: "TOPICS", sortOrder: 2, isSystem: false, status: "active" },
  { id: "csec_event", key: "event", label: "イベント", eyebrow: "EVENT", sortOrder: 3, isSystem: false, status: "active" },
  { id: "csec_other", key: "other", label: "その他", eyebrow: "MORE", sortOrder: 4, isSystem: true, status: "active" },
]
