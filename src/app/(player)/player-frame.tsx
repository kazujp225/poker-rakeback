"use client";

import Link from "next/link";
import { useAuth } from "@/lib/hooks/use-auth";
import { useState, useEffect } from "react";
import { INK, BORDER } from "@/lib/theme";
import { AppFrame } from "@/components/app-frame";

const tabs = [
  { href: "/player/home", label: "ホーム", labelEn: "HOME" },
  { href: "/player/availability", label: "予定", labelEn: "PLAN" },
  { href: "/player/session", label: "稼働", labelEn: "PLAY" },
  { href: "/player/points", label: "ポイント", labelEn: "PT" },
  { href: "/player/tickets", label: "チケット", labelEn: "TICKET" },
  { href: "/player/profile", label: "マイページ", labelEn: "MY" },
] as const;

export function PlayerFrame({ children }: { children: React.ReactNode }) {
  const { user, isLoading, signOut } = useAuth();
  const [mounted, setMounted] = useState(false);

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
      logoText="player."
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
              OUT
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              LOGIN
            </Link>
          )}
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
