"use client";

import { useAuth } from "@/lib/hooks/use-auth";
import { INK, PINK } from "@/lib/theme";
import { AppFrame, UnauthenticatedMessage } from "@/components/app-frame";

const tabs = [
  { href: "/admin/dashboard", label: "ダッシュ", labelEn: "DASH" },
  { href: "/admin/kyc-verifications", label: "本人確認", labelEn: "KYC" },
  { href: "/admin/promo-applications", label: "プロモ", labelEn: "PROMO" },
  { href: "/admin/point-approvals", label: "ポイント", labelEn: "POINT" },
  { href: "/admin/content", label: "CMS", labelEn: "CMS" },
  { href: "/admin/more", label: "その他", labelEn: "MORE" },
] as const;

export function AdminFrame({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, signOut } = useAuth();

  if (!isAuthenticated || user?.role !== "admin") {
    return <UnauthenticatedMessage message="管理者としてログインしてください。" />;
  }

  return (
    <AppFrame
      tabs={tabs}
      logoText="admin."
      logoHref="/admin/dashboard"
      headerRight={
        <>
          <span className="text-[10px] font-bold" style={{ opacity: 0.5 }}>{user.name}</span>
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
