"use client";

import Link from "next/link";
import { useAuth } from "@/lib/hooks/use-auth";
import { useState, useEffect } from "react";
import { INK, BORDER } from "@/lib/theme";
import { AppFrame } from "@/components/app-frame";
import { useI18n } from "@/lib/i18n";

export function PlayerFrame({ children }: { children: React.ReactNode }) {
  const { user, isLoading, signOut } = useAuth();
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);

  const tabs = [
    { href: "/player/home", label: t("home"), labelEn: locale === "en" ? "HOME" : t("home") },
    { href: "/player/availability", label: t("plan"), labelEn: locale === "en" ? "SCHEDULE" : t("plan") },
    { href: "/player/session", label: t("play"), labelEn: locale === "en" ? "PLAY" : t("play") },
    { href: "/player/points", label: t("points"), labelEn: locale === "en" ? "POINTS" : t("points") },
    { href: "/player/tickets", label: t("tickets"), labelEn: locale === "en" ? "TICKETS" : t("tickets") },
    { href: "/player/profile", label: t("my_page"), labelEn: locale === "en" ? "MY PAGE" : t("my_page") },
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

  return (
    <AppFrame
      tabs={tabs}
      logoText={t("player")}
      logoHref="/player/home"
      headerRight={
        <>
          {user && (
            <span className="text-[11px] font-bold" style={{ opacity: 0.5 }}>{user.name}</span>
          )}
          {user ? (
            <button
              type="button"
              onClick={signOut}
              className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
              style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
            >
              {t("logout")}
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              {t("login")}
            </Link>
          )}
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
