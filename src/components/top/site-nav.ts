// ログイン前の公開サイト（ニュースサイト）の共通ナビゲーション定義。
// ヘッダー・フッター・モバイルメニューで同じ並びを使う。

import { canViewGuide } from "@/lib/types/role";

// adminAndShopOnly の項目は、管理者・店舗アカウントでログインしている時だけ表示する。
export type SiteNavItem = { label: string; href: string; adminAndShopOnly?: boolean };

export const SITE_NAV: SiteNavItem[] = [
  { label: "ホーム", href: "/" },
  { label: "最新ニュース", href: "/news" },
  { label: "大会情報", href: "/events" },
  { label: "特集", href: "/features" },
  { label: "会員限定特典", href: "/benefits" },
  { label: "使い方", href: "/guide", adminAndShopOnly: true },
];

// 使い方ガイドは管理者・店舗アカウント専用のため、閲覧できるロールにだけリンクを出す。
export function visibleSiteNav(role?: string): SiteNavItem[] {
  return SITE_NAV.filter((item) => !item.adminAndShopOnly || canViewGuide(role));
}

export const SITE_DESCRIPTION =
  "Poker Bananaは、海外ポーカーの最新情報と、会員限定特典、稼働時間・ポイント管理を提供するサービスです。";

export const OFFICIAL_X_URL = "https://x.com/pokerbananaoffi?s=20";
