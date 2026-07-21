"use client";

import Link from "next/link";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK } from "@/lib/theme";
import { AppFrame, UnauthenticatedMessage } from "@/components/app-frame";
import { useI18n } from "@/lib/i18n";

import { useState, useEffect } from "react";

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
            className="whitespace-nowrap rounded-full border px-2.5 py-1 text-[9px] font-black tracking-[0.08em]"
            style={{ borderColor: "rgba(255,255,255,0.12)", color: INK }}
          >
            HOME ↗
          </Link>
          <span className="hidden text-[10px] font-bold sm:inline" style={{ opacity: 0.5 }}>{user.name}</span>
          <button
            type="button"
            onClick={signOut}
            className="whitespace-nowrap rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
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
