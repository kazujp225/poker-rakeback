"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { cn } from "@/lib/cn";

const tabs = [
  { href: "/player/home", label: "ホーム" },
  { href: "/player/session", label: "稼働" },
  { href: "/player/points", label: "ポイント" },
  { href: "/player/profile", label: "マイページ" },
];

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, signOut } = useMockStore();

  useEffect(() => {
    if (state.auth.role && state.auth.role !== "player") {
      router.replace("/login");
    }
  }, [state.auth.role, router]);

  const auth = state.auth;
  const player = auth.role === "player" ? state.players.find((p) => p.id === auth.playerId) : null;

  return (
    <div className="min-h-screen pb-20 bg-[#f8f9fb]">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e7e7e7]">
        <div className="max-w-[560px] mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/player/home" className="font-bold text-[16px] text-[#323232]">
            Poker Rakeback
          </Link>
          {player ? (
            <button
              onClick={() => {
                signOut();
                router.push("/login");
              }}
              className="text-[13px] text-[#2864f0] font-bold"
            >
              ログアウト
            </button>
          ) : (
            <Link href="/login" className="text-[13px] text-[#2864f0] font-bold">ログイン</Link>
          )}
        </div>
        {player && (
          <div className="max-w-[560px] mx-auto px-4 pb-2 text-[12px] text-[#8c8989]">
            プレイヤー: <span className="text-[#323232] font-bold">{player.screenName}</span>
          </div>
        )}
      </header>

      <main className="max-w-[560px] mx-auto">{children}</main>

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#e7e7e7] z-40">
        <div className="max-w-[560px] mx-auto grid grid-cols-4">
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={cn(
                  "flex items-center justify-center h-16 text-[13px] border-t-2",
                  active
                    ? "text-[#2864f0] font-bold border-[#2864f0]"
                    : "text-[#595959] border-transparent"
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
