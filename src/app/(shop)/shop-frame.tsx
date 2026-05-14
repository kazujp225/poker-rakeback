"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK, PINK, YELLOW, headingEn, BORDER } from "@/lib/theme";

const tabs = [
  { href: "/shop/dashboard", label: "席", labelEn: "SEAT" },
  { href: "/shop/promo-approvals", label: "認証", labelEn: "AUTH" },
  { href: "/shop/sessions", label: "履歴", labelEn: "LOG" },
  { href: "/shop/more", label: "その他", labelEn: "MORE" },
];

export function ShopFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isAuthenticated, signOut } = useAuth();

  if (!isAuthenticated || user?.role !== "shop_staff") {
    return (
      <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
        <div className="mx-auto max-w-[560px] p-6">
          <p className="text-[14px]">店舗スタッフとしてログインしてください。</p>
          <Link href="/login" className="mt-2 inline-block font-bold" style={{ color: PINK }}>ログインへ</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-[72px]" style={{ background: "#0B0E11", color: INK }}>
      <header
        className="sticky top-0 z-30 border-b"
        style={{ borderColor: BORDER, background: "rgba(11,14,17,0.95)" }}
      >
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/shop/dashboard" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border text-[9px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: YELLOW, color: INK }}>
              PB
            </span>
            <div>
              <div className="text-[8px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 15 }}>shop.</div>
            </div>
          </Link>
          <div className="flex items-center gap-3">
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
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[560px]">{children}</main>

      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t"
        style={{ borderColor: "rgba(255,255,255,0.12)", background: "#14171C" }}
      >
        <div className="mx-auto grid max-w-[560px] grid-cols-4">
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className="relative flex flex-col items-center justify-center py-2.5"
                style={{ borderTop: active ? `2px solid ${PINK}` : "2px solid transparent" }}
              >
                <span
                  className="text-[9px] font-black tracking-[0.12em]"
                  style={{ color: active ? PINK : "rgba(255,255,255,0.55)" }}
                >
                  {t.labelEn}
                </span>
                <span
                  className="mt-0.5 text-[11px] font-bold"
                  style={{ color: active ? INK : "rgba(255,255,255,0.4)" }}
                >
                  {t.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
