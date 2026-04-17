"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { cn } from "@/lib/cn";

const tabs = [
  { href: "/admin/dashboard", label: "ダッシュ" },
  { href: "/admin/promo-applications", label: "プロモ" },
  { href: "/admin/point-approvals", label: "ポイント" },
  { href: "/admin/more", label: "その他" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, signOut } = useMockStore();

  useEffect(() => {
    if (state.auth.role !== null && state.auth.role !== "admin") {
      router.replace("/login");
    }
  }, [state.auth.role, router]);

  if (state.auth.role !== "admin") {
    return (
      <div className="min-h-screen bg-[#f8f9fb]">
        <div className="max-w-[560px] mx-auto p-6">
          <p className="mb-2 text-[14px] text-[#595959]">
            管理者としてログインしてください。
          </p>
          <Link href="/login" className="text-[#2864f0] underline">ログインへ</Link>
        </div>
      </div>
    );
  }

  const adminId = state.auth.adminId;
  const admin = state.admins.find((a) => a.id === adminId);
  const pendingPromo = state.promoApplications.filter((a) => a.adminStatus === "pending").length;
  const pendingPoints = state.ledger.filter((e) => e.status === "pending" && e.entryType === "grant").length;

  return (
    <div className="min-h-screen pb-20 bg-[#f8f9fb]">
      <header className="sticky top-0 z-30 bg-white border-b border-[#e7e7e7]">
        <div className="max-w-[560px] mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/admin/dashboard" className="font-bold text-[15px] text-[#323232]">
            Poker Rakeback
          </Link>
          <button
            onClick={() => {
              signOut();
              router.push("/login");
            }}
            className="text-[13px] text-[#2864f0] font-bold"
          >
            ログアウト
          </button>
        </div>
        <div className="max-w-[560px] mx-auto px-4 pb-2 flex items-center gap-2 text-[12px]">
          <span className="inline-block px-2 h-5 rounded-[4px] bg-[#fbe0e4] text-[#a51826] font-bold leading-5">管理者</span>
          <span className="text-[#595959]">{admin?.name ?? "-"}</span>
        </div>
      </header>

      <main className="max-w-[560px] mx-auto">{children}</main>

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#e7e7e7] z-40">
        <div className="max-w-[560px] mx-auto grid grid-cols-4">
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            const badge =
              t.href === "/admin/promo-applications" && pendingPromo > 0 ? pendingPromo :
              t.href === "/admin/point-approvals" && pendingPoints > 0 ? pendingPoints : null;
            return (
              <Link
                key={t.href}
                href={t.href}
                className={cn(
                  "flex items-center justify-center h-16 text-[13px] border-t-2 relative",
                  active
                    ? "text-[#2864f0] font-bold border-[#2864f0]"
                    : "text-[#595959] border-transparent"
                )}
              >
                {t.label}
                {badge !== null && (
                  <span className="absolute top-2 right-3 text-[10px] font-bold bg-[#dc1e32] text-white rounded-full h-4 min-w-4 px-1 flex items-center justify-center">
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
