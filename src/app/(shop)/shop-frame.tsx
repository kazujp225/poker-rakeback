"use client";

import { useAuth } from "@/lib/hooks/use-auth";
import { INK, PINK } from "@/lib/theme";
import { AppFrame, UnauthenticatedMessage } from "@/components/app-frame";

import { useState, useEffect } from "react";

const tabs = [
  { href: "/shop/dashboard", label: "席", labelEn: "SEAT" },
  { href: "/shop/promo-approvals", label: "認証", labelEn: "AUTH" },
  { href: "/shop/sessions", label: "履歴", labelEn: "LOG" },
  { href: "/shop/more", label: "その他", labelEn: "MORE" },
] as const;

export function ShopFrame({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0B0E11", color: INK }}>
        <p className="text-[13px] text-[#6B7280]">読み込み中...</p>
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== "shop_staff") {
    return <UnauthenticatedMessage message="店舗スタッフとしてログインしてください。" />;
  }

  return (
    <AppFrame
      tabs={tabs}
      logoText="shop."
      logoHref="/shop/dashboard"
      headerRight={
        <>
          <div className="text-right">
            <div className="text-[10px] font-black" style={{ color: PINK }}>{user.name}</div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
            style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
          >
            OUT
          </button>
        </>
      }
    >
      {children}
    </AppFrame>
  );
}
