"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useMockStore } from "@/lib/mock-store/provider";
import { useRequireRole } from "@/lib/mock-store/use-require-role";
import { INK, PINK, YELLOW, headingEn } from "@/lib/theme";

const tabs = [
  { href: "/player/home", label: "ホーム", labelEn: "HOME" },
  { href: "/player/session", label: "稼働", labelEn: "PLAY" },
  { href: "/player/points", label: "ポイント", labelEn: "PT" },
  { href: "/player/profile", label: "マイページ", labelEn: "MY" },
];

export function PlayerFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, signOut } = useMockStore();
  useRequireRole("player");

  const auth = state.auth;
  const player = auth.role === "player" ? state.players.find((p) => p.id === auth.playerId) : null;

  return (
    <div className="min-h-screen pb-[72px]" style={{ background: "#fffdf7", color: INK }}>
      {/* Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{ borderColor: INK, background: "rgba(255,253,247,0.92)", backdropFilter: "blur(14px)" }}
      >
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/player/home" className="flex items-center gap-2.5">
            <span className="relative block h-7 w-7 rounded-full border" style={{ borderColor: INK, background: YELLOW }}>
              <span className="ants-bob absolute inset-0 block">
                <Image src="/monkey/monkey-01.png" alt="" fill unoptimized className="object-contain p-0.5" />
              </span>
            </span>
            <div>
              <div className="text-[8px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 15 }}>player.</div>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            {player && (
              <span className="text-[11px] font-bold" style={{ opacity: 0.5 }}>{player.screenName}</span>
            )}
            {player ? (
              <button
                type="button"
                onClick={() => { signOut(); router.push("/login"); }}
                className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
                style={{ borderColor: "rgba(36,25,22,0.2)", color: INK }}
              >
                OUT
              </button>
            ) : (
              <Link
                href="/login"
                className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
                style={{ borderColor: INK, color: INK }}
              >
                LOGIN
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[560px]">{children}</main>

      {/* Bottom Tabs */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t"
        style={{ borderColor: INK, background: "#fffdf7" }}
      >
        <div className="mx-auto grid max-w-[560px] grid-cols-4">
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className="flex flex-col items-center justify-center py-2.5"
                style={{ borderTop: active ? `2px solid ${PINK}` : "2px solid transparent" }}
              >
                <span
                  className="text-[9px] font-black tracking-[0.12em]"
                  style={{ color: active ? PINK : "rgba(36,25,22,0.35)" }}
                >
                  {t.labelEn}
                </span>
                <span
                  className="mt-0.5 text-[11px] font-bold"
                  style={{ color: active ? INK : "rgba(36,25,22,0.45)" }}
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
