// ログイン前の公開サイト（ニュースサイト）の共通ナビゲーション定義。
// ヘッダー・フッター・モバイルメニューで同じ並びを使う。

export type SiteNavItem = { label: string; href: string };

export const SITE_NAV: SiteNavItem[] = [
  { label: "ホーム", href: "/" },
  { label: "最新ニュース", href: "/news" },
  { label: "大会情報", href: "/events" },
  { label: "特集", href: "/features" },
  // 特集と同じ記事種別だが、カテゴリー「海外ポーカーガイド」で絞った状態を開く
  { label: "海外ポーカーガイド", href: "/features?category=guide" },
  { label: "会員限定特典", href: "/benefits" },
];

export const SITE_DESCRIPTION =
  "Poker Bananaは、海外ポーカーの最新情報と、会員限定特典、稼働時間・ポイント管理を提供するサービスです。";

export const OFFICIAL_X_URL = "https://x.com/pokerbananaoffi?s=20";
