"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { RoleSwitcher } from "@/components/nav/role-switcher";
import { cn } from "@/lib/cn";

const tabs = [
  { href: "/player/home", label: "ホーム", icon: "🏠" },
  { href: "/player/session", label: "稼働", icon: "🎴" },
  { href: "/player/points", label: "ポイント", icon: "⭐" },
  { href: "/player/profile", label: "マイページ", icon: "👤" },
];

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state } = useMockStore();

  useEffect(() => {
    if (state.auth.role && state.auth.role !== "player") {
      router.replace("/login");
    }
  }, [state.auth.role, router]);

  // 未ログインでもUI表示はするが、実データは空
  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e7e7e7]">
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 h-14 flex items-center justify-between">
          <Link href="/player/home" className="font-bold text-[18px] text-[#323232]">
            Poker Rakeback
          </Link>
          <RoleSwitcher />
        </div>
      </header>

      {/* PC / tablet sidebar + content */}
      <div className="md:flex md:max-w-[1200px] md:mx-auto">
        <aside className="hidden md:block w-56 shrink-0 px-4 py-6">
          <nav className="space-y-1">
            {tabs.map((t) => {
              const active = pathname?.startsWith(t.href);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={cn(
                    "flex items-center gap-2 h-11 px-3 rounded-[8px] text-[14px]",
                    active ? "bg-[#e3ecfd] text-[#1e46aa] font-bold" : "text-[#323232] hover:bg-[#f0f4fa]"
                  )}
                >
                  <span>{t.icon}</span>
                  <span>{t.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>
        <main className="flex-1">{children}</main>
      </div>

      {/* Mobile bottom tabs */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-[#e7e7e7] z-40">
        <div className="grid grid-cols-4">
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 h-16 text-[11px]",
                  active ? "text-[#2864f0] font-bold" : "text-[#595959]"
                )}
              >
                <span className="text-[18px]">{t.icon}</span>
                <span>{t.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
