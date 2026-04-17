"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { cn } from "@/lib/cn";

type NavItem = { href: string; label: string; icon: string };
type NavSection = { title: string; items: NavItem[] };

const navSections: NavSection[] = [
  {
    title: "運用",
    items: [
      { href: "/admin/dashboard", label: "ダッシュボード", icon: "📊" },
      { href: "/admin/promo-applications", label: "プロモ申込承認", icon: "📝" },
      { href: "/admin/point-approvals", label: "ポイント付与承認", icon: "✅" },
      { href: "/admin/point-exchanges", label: "ポイント交換承認", icon: "💱" },
    ],
  },
  {
    title: "マスタ",
    items: [
      { href: "/admin/players", label: "プレイヤー管理", icon: "👥" },
      { href: "/admin/rooms", label: "国・ルーム管理", icon: "🏢" },
      { href: "/admin/shop-staffs", label: "店舗スタッフ管理", icon: "🧑‍💼" },
    ],
  },
  {
    title: "ポイント設計",
    items: [
      { href: "/admin/campaigns", label: "キャンペーン/ルール", icon: "🎯" },
      { href: "/admin/exchange-rates", label: "換算レート", icon: "💴" },
      { href: "/admin/exchange-menus", label: "交換メニュー", icon: "🧾" },
    ],
  },
  {
    title: "コンテンツ",
    items: [
      { href: "/admin/promotions", label: "プロモ・広告CMS", icon: "📣" },
    ],
  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state } = useMockStore();

  useEffect(() => {
    if (state.auth.role !== null && state.auth.role !== "admin") {
      router.replace("/login");
    }
  }, [state.auth.role, router]);

  if (state.auth.role !== "admin") {
    return (
      <div className="p-6">
        <p className="mb-2 text-[14px] text-[#595959]">
          管理者としてログインしてください。
        </p>
        <Link href="/login" className="text-[#2864f0] underline">
          ログインへ
        </Link>
      </div>
    );
  }

  const adminId = state.auth.adminId;
  const admin = state.admins.find((a) => a.id === adminId);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e7e7e7]">
        <div className="px-4 md:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="font-bold text-[16px] text-[#323232]">
              Poker Rakeback
            </Link>
            <span className="text-[12px] px-2 py-0.5 rounded-[4px] bg-[#fbe0e4] text-[#a51826] font-bold">
              管理者
            </span>
            <span className="text-[13px] text-[#595959] hidden sm:inline">
              {admin?.name ?? "-"}
            </span>
          </div>
          <RoleSwitcher />
        </div>
      </header>

      <div className="flex">
        <aside className="w-60 shrink-0 border-r border-[#e7e7e7] bg-white min-h-[calc(100vh-56px)]">
          <nav className="p-3 space-y-4">
            {navSections.map((section) => (
              <div key={section.title}>
                <div className="px-3 pb-1 text-[11px] font-bold text-[#8c8989] uppercase tracking-wider">
                  {section.title}
                </div>
                <div className="space-y-1">
                  {section.items.map((t) => {
                    const active = pathname?.startsWith(t.href);
                    return (
                      <Link
                        key={t.href}
                        href={t.href}
                        className={cn(
                          "flex items-center gap-2 h-10 px-3 rounded-[8px] text-[14px]",
                          active
                            ? "bg-[#e3ecfd] text-[#1e46aa] font-bold"
                            : "text-[#323232] hover:bg-[#f0f4fa]"
                        )}
                      >
                        <span>{t.icon}</span>
                        <span>{t.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
