"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useMockStore } from "@/lib/mock-store/provider";
import { useRequireRole } from "@/lib/mock-store/use-require-role";
import { INK, PINK, YELLOW, headingEn } from "@/lib/theme";

const tabs = [
  { href: "/shop/dashboard", label: "席", labelEn: "SEAT" },
  { href: "/shop/promo-approvals", label: "認証", labelEn: "AUTH" },
  { href: "/shop/sessions", label: "履歴", labelEn: "LOG" },
  { href: "/shop/more", label: "その他", labelEn: "MORE" },
];

export function ShopFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, signOut } = useMockStore();
  useRequireRole("shop_staff");

  if (state.auth.role !== "shop_staff") {
    return (
      <div className="min-h-screen" style={{ background: "#fffdf7", color: INK }}>
        <div className="mx-auto max-w-[560px] p-6">
          <p className="text-[14px]">店舗スタッフとしてログインしてください。</p>
          <Link href="/login" className="mt-2 inline-block font-bold" style={{ color: PINK }}>ログインへ</Link>
        </div>
      </div>
    );
  }

  const roomId = state.auth.roomId;
  const staffId = state.auth.staffId;
  const room = state.rooms.find((r) => r.id === roomId);
  const staff = state.shopStaffs.find((s) => s.id === staffId);
  const pendingApprovals = state.shopApprovals.filter(
    (sa) => sa.roomId === roomId && sa.shopStatus === "pending"
  ).length;

  return (
    <div className="min-h-screen pb-[72px]" style={{ background: "#fffdf7", color: INK }}>
      <header
        className="sticky top-0 z-30 border-b"
        style={{ borderColor: INK, background: "rgba(255,253,247,0.92)", backdropFilter: "blur(14px)" }}
      >
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/shop/dashboard" className="flex items-center gap-2.5">
            <span className="relative block h-7 w-7 rounded-full border" style={{ borderColor: INK, background: YELLOW }}>
              <span className="ants-bob absolute inset-0 block">
                <Image src="/monkey/monkey-01.png" alt="" fill unoptimized className="object-contain p-0.5" />
              </span>
            </span>
            <div>
              <div className="text-[8px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 15 }}>shop.</div>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] font-black" style={{ color: PINK }}>{room?.name ?? "—"}</div>
              <div className="text-[10px]" style={{ opacity: 0.5 }}>{staff?.name}</div>
            </div>
            <button
              type="button"
              onClick={() => { signOut(); router.push("/login"); }}
              className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
              style={{ borderColor: "rgba(36,25,22,0.2)", color: INK }}
            >
              OUT
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[560px]">{children}</main>

      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t"
        style={{ borderColor: INK, background: "#fffdf7" }}
      >
        <div className="mx-auto grid max-w-[560px] grid-cols-4">
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            const badge = t.href === "/shop/promo-approvals" && pendingApprovals > 0 ? pendingApprovals : null;
            return (
              <Link
                key={t.href}
                href={t.href}
                className="relative flex flex-col items-center justify-center py-2.5"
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
                {badge !== null && (
                  <span className="absolute right-3 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#dc1e32] px-1 text-[10px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
