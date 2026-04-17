"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { cn } from "@/lib/cn";

const navItems = [
  { href: "/shop/dashboard", label: "席ダッシュボード", icon: "🪑" },
  { href: "/shop/promo-approvals", label: "プロモ認証", icon: "📝" },
  { href: "/shop/players", label: "プレイヤー", icon: "👥" },
  { href: "/shop/sessions", label: "稼働履歴", icon: "🕐" },
  { href: "/shop/point-approvals", label: "ポイント承認", icon: "⭐" },
  { href: "/shop/billing", label: "支払金額", icon: "💰" },
  { href: "/shop/tables", label: "テーブルマスタ", icon: "🎴" },
];

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state } = useMockStore();

  useEffect(() => {
    if (state.auth.role && state.auth.role !== "shop_staff") {
      router.replace("/login");
    }
  }, [state.auth.role, router]);

  if (state.auth.role !== "shop_staff") {
    return (
      <div className="p-6">
        <p>店舗スタッフとしてログインしてください。</p>
        <Link href="/login" className="text-[#2864f0] underline">ログインへ</Link>
      </div>
    );
  }

  const authRoomId = state.auth.roomId;
  const room = state.rooms.find((r) => r.id === authRoomId);
  const pendingApprovals = state.shopApprovals.filter(
    (sa) => sa.roomId === authRoomId && sa.shopStatus === "pending"
  ).length;
  const pendingPoints = state.ledger.filter((e) => e.status === "pending" && e.entryType === "grant" && state.sessions.find((s) => s.id === e.relatedSessionId)?.roomId === authRoomId).length;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e7e7e7]">
        <div className="px-4 md:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/shop/dashboard" className="font-bold text-[16px] text-[#323232]">
              Poker Rakeback
            </Link>
            <span className="text-[12px] px-2 py-0.5 rounded-[4px] bg-[#f0f4fa] text-[#1e46aa] font-bold">店舗</span>
            <span className="text-[13px] text-[#595959] hidden sm:inline">{room?.name}</span>
          </div>
          <RoleSwitcher />
        </div>
      </header>

      <div className="flex">
        <aside className="w-56 shrink-0 border-r border-[#e7e7e7] bg-white min-h-[calc(100vh-56px)]">
          <nav className="p-3 space-y-1">
            {navItems.map((t) => {
              const active = pathname?.startsWith(t.href);
              const badge =
                t.href === "/shop/promo-approvals" && pendingApprovals > 0 ? pendingApprovals :
                t.href === "/shop/point-approvals" && pendingPoints > 0 ? pendingPoints : null;
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={cn(
                    "flex items-center justify-between h-10 px-3 rounded-[8px] text-[14px]",
                    active ? "bg-[#e3ecfd] text-[#1e46aa] font-bold" : "text-[#323232] hover:bg-[#f0f4fa]"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span>{t.icon}</span>
                    <span>{t.label}</span>
                  </span>
                  {badge !== null && (
                    <span className="text-[11px] font-bold bg-[#dc1e32] text-white rounded-full h-5 min-w-5 px-1.5 flex items-center justify-center">
                      {badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </aside>
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
