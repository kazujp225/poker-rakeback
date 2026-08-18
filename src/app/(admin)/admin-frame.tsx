"use client";

import Link from "next/link";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK } from "@/lib/theme";
import {
  AppFrame,
  UnauthenticatedMessage,
  type AdminNavGroup,
} from "@/components/app-frame";
import { useI18n } from "@/lib/i18n";

import { useState, useEffect } from "react";

const ADMIN_NAVIGATION = [
  {
    label: "Dashboard",
    items: [{ href: "/admin/dashboard", label: "ダッシュボード" }],
  },
  {
    label: "Approvals",
    items: [
      { href: "/admin/promo-applications", label: "プロモ申請" },
      { href: "/admin/point-approvals", label: "ポイント付与" },
      { href: "/admin/session-corrections", label: "稼働時間修正" },
      { href: "/admin/point-exchanges", label: "交換申請" },
      { href: "/admin/kyc-verifications", label: "本人確認" },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/admin/active-sessions", label: "稼働セッション" },
      { href: "/admin/point-purchases", label: "ポイント決済履歴" },
      { href: "/admin/movements", label: "テーブル移動履歴" },
    ],
  },
  {
    label: "Master",
    items: [
      { href: "/admin/players", label: "プレイヤー" },
      { href: "/admin/rooms", label: "国・ルーム" },
      { href: "/admin/tables", label: "テーブル・レート" },
      { href: "/admin/shop-staffs", label: "店舗アカウント" },
      { href: "/admin/admins", label: "管理者アカウント" },
      { href: "/admin/exchange-rates", label: "換算レート" },
      { href: "/admin/store-products", label: "店舗商品" },
      { href: "/admin/room-point-settings", label: "店舗ポイント設定" },
      { href: "/admin/exchange-menus", label: "交換メニュー" },
    ],
  },
  {
    label: "Content",
    items: [
      { href: "/admin/content", label: "プロモ・広告" },
      { href: "/admin/campaigns", label: "キャンペーン" },
      { href: "/admin/promotions", label: "プロモーション" },
    ],
  },
] as const satisfies readonly AdminNavGroup[];

export function AdminFrame({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const tabs = [
    { href: "/admin/dashboard", label: t("dashboard"), labelEn: locale === "en" ? "DASH" : t("dashboard") },
    { href: "/admin/promo-applications", label: t("promo_verification"), labelEn: locale === "en" ? "PROMO" : t("promo_verification") },
    { href: "/admin/point-approvals", label: t("points"), labelEn: locale === "en" ? "POINT" : t("points") },
    { href: "/admin/content", label: t("content"), labelEn: locale === "en" ? "CONTENT" : t("content") },
    { href: "/admin/more", label: t("more"), labelEn: locale === "en" ? "MORE" : t("more") },
  ] as const;

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0B0E11", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-white/60" />
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== "admin") {
    return <UnauthenticatedMessage message="管理者としてログインしてください。" />;
  }

  return (
    <AppFrame
      variant="admin-console"
      adminNavigation={ADMIN_NAVIGATION}
      tabs={tabs}
      logoText={t("admin")}
      logoHref="/admin/dashboard"
      headerRight={
        <>
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            title="公開ホームを別タブで開く"
            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-[2px] border px-3 text-[10px] font-bold tracking-[0.08em]"
            style={{ borderColor: "rgba(255,255,255,0.12)", color: INK }}
          >
            HOME ↗
          </Link>
          <span className="hidden text-[10px] font-bold sm:inline" style={{ opacity: 0.5 }}>{user.name}</span>
          <button
            type="button"
            onClick={signOut}
            className="min-h-11 whitespace-nowrap rounded-[2px] border px-3 text-[10px] font-bold tracking-[0.08em]"
            style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
          >
            {t("logout")}
          </button>
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
