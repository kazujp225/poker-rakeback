"use client";

import { useState, useEffect, useTransition } from "react";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK, PINK, BORDER, inputCls } from "@/lib/theme";
import { AppFrame, UnauthenticatedMessage } from "@/components/app-frame";
import { useMockStore } from "@/lib/mock-store/provider";
import { changeShopStaffPassword } from "@/lib/actions/auth";
import { toast } from "@/components/ui/toaster";
import { useI18n } from "@/lib/i18n";

export function ShopFrame({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();
  const [mounted, setMounted] = useState(false);
  const { state, setState } = useMockStore();
  const { locale, t } = useI18n();
  const tabs = [
    { href: "/shop/checkout", label: "QR会計", labelEn: locale === "en" ? "PAY" : "QR会計" },
    { href: "/shop/dashboard", label: t("seat"), labelEn: locale === "en" ? "SEAT" : t("seat") },
    { href: "/shop/point-approvals", label: t("points"), labelEn: locale === "en" ? "POINT" : t("points") },
    { href: "/shop/sessions", label: t("history"), labelEn: locale === "en" ? "LOG" : t("history") },
    { href: "/shop/more", label: t("more"), labelEn: locale === "en" ? "MORE" : t("more") },
  ] as const;

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0B0E11", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-white/60" />
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== "shop_staff") {
    return <UnauthenticatedMessage message="店舗スタッフとしてログインしてください。" />;
  }

  const staff = state.shopStaffs.find((s) => s.id === user.id);
  // 固定デモパスワードはDB上の初期パスワードとは別経路で認証するため、
  // デモセッションにDBパスワードを要求しない。通常アカウントの初回変更は維持する。
  const mustChange = !user.isDemo && (staff?.mustChangePassword ?? false);

  const handlePasswordSuccess = () => {
    setState((prev) => ({
      ...prev,
      shopStaffs: prev.shopStaffs.map((s) =>
        s.id === user.id ? { ...s, mustChangePassword: false } : s
      ),
    }));
  };

  return (
    <AppFrame
      tabs={mustChange ? [] : tabs}
      logoText={t("shop")}
      logoHref={mustChange ? "#" : "/shop/dashboard"}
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
            {t("logout")}
          </button>
        </>
      }
    >
      {mustChange ? (
        <ForceChangePasswordForm staffId={user.id} onSuccess={handlePasswordSuccess} />
      ) : (
        children
      )}
    </AppFrame>
  );
}

function ForceChangePasswordForm({
  staffId,
  onSuccess,
}: {
  staffId: string;
  onSuccess: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPending, startTransition] = useTransition();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      alert("新しいパスワードと確認用パスワードが一致しません");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.append("currentPassword", currentPassword);
      formData.append("newPassword", newPassword);

      const res = await changeShopStaffPassword(staffId, formData);
      if (res.success) {
        toast("パスワードを変更しました", "success");
        onSuccess();
      } else {
        alert(res.error || "パスワードの変更に失敗しました");
      }
    });
  };

  return (
    <div className="max-w-md mx-auto py-12 px-6">
      <div className="rounded-[6px] border p-6 bg-transparent" style={{ borderColor: BORDER }}>
        <h2 className="text-[20px] font-bold mb-2">初回パスワード変更</h2>
        <p className="text-[13px] opacity-60 mb-6">
          初期パスワードから新しいパスワードへ変更するまで、店舗機能はご利用いただけません。
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              現在のパスワード（初期パスワード）
            </label>
            <input
              type="password"
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              disabled={isPending}
            />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              新しいパスワード
            </label>
            <input
              type="password"
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              disabled={isPending}
            />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              新しいパスワード（確認）
            </label>
            <input
              type="password"
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              disabled={isPending}
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-full border-2 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            disabled={isPending}
          >
            {isPending ? "変更中..." : "パスワードを変更する"}
          </button>
        </form>
      </div>
    </div>
  );
}
