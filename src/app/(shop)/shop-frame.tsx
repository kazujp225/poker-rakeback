"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK, PINK, BORDER, inputCls, DARK, ACCENT } from "@/lib/theme";
import { AppFrame, UnauthenticatedMessage } from "@/components/app-frame";
import {
  changeShopStaffPassword,
  getShopStaffPasswordState,
} from "@/lib/actions/auth";
import { toast } from "@/components/ui/toaster";
import { useI18n } from "@/lib/i18n";

type PasswordGate = {
  staffId: string;
  mustChangePassword: boolean;
};

export function resolveShopPasswordGate(
  staffId: string,
  passwordGate: PasswordGate | null,
  deniedStaffId: string | null,
): "loading" | "denied" | "change-password" | "ready" {
  if (deniedStaffId === staffId) return "denied";
  if (passwordGate?.staffId !== staffId) return "loading";
  return passwordGate.mustChangePassword ? "change-password" : "ready";
}

export function ShopFrame({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const currentShopPathRef = useRef<string | null>(null);
  const previousShopPathRef = useRef<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [passwordGate, setPasswordGate] = useState<PasswordGate | null>(null);
  const [deniedStaffId, setDeniedStaffId] = useState<string | null>(null);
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

  useEffect(() => {
    const previousPath = currentShopPathRef.current;
    if (previousPath && previousPath !== pathname && previousPath.startsWith("/shop/")) {
      previousShopPathRef.current = previousPath;
    }
    currentShopPathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!mounted || isLoading || !isAuthenticated || user?.role !== "shop_staff") {
      setPasswordGate(null);
      setDeniedStaffId(null);
      return;
    }

    const staffId = user.id;
    let cancelled = false;
    setPasswordGate(null);
    setDeniedStaffId(null);

    void getShopStaffPasswordState()
      .then(({ mustChangePassword }) => {
        if (!cancelled) {
          setPasswordGate({ staffId, mustChangePassword });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDeniedStaffId(staffId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [mounted, isLoading, isAuthenticated, user?.id, user?.role]);

  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[color:rgba(var(--overlay-rgb),0.1)] border-t-white/60" />
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== "shop_staff") {
    return <UnauthenticatedMessage message="店舗スタッフとしてログインしてください。" />;
  }

  const passwordGateView = resolveShopPasswordGate(
    user.id,
    passwordGate,
    deniedStaffId,
  );

  if (passwordGateView === "denied") {
    return <UnauthenticatedMessage message="店舗アカウントが無効です。" />;
  }

  if (passwordGateView === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[color:rgba(var(--overlay-rgb),0.1)] border-t-white/60" />
      </div>
    );
  }

  const mustChange = passwordGateView === "change-password";

  const handlePasswordSuccess = () => {
    window.location.assign("/login");
  };

  const handleBack = () => {
    if (previousShopPathRef.current) {
      router.back();
      return;
    }

    try {
      const referrer = new URL(document.referrer);
      if (referrer.origin === window.location.origin && referrer.pathname.startsWith("/shop/")) {
        router.back();
        return;
      }
    } catch {
      // 直リンクや外部サイトからの遷移では店舗トップへ戻す。
    }

    router.push("/shop/dashboard");
  };

  return (
    <AppFrame
      tabs={mustChange ? [] : tabs}
      logoText={t("shop")}
      logoHref={mustChange ? "#" : "/shop/dashboard"}
      contentWidth="wide"
      headerRight={
        <>
          <div className="hidden text-right lg:block">
            <div className="hidden text-[10px] font-black sm:block" style={{ color: PINK }}>{user.name}</div>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.08em]"
            style={{ borderColor: "rgba(var(--overlay-rgb),0.05)", color: INK }}
          >
            {t("logout")}
          </button>
        </>
      }
    >
      {mustChange ? (
        <ForceChangePasswordForm staffId={user.id} onSuccess={handlePasswordSuccess} />
      ) : (
        <>
          {pathname !== "/shop/dashboard" && (
            <div className="px-4 pt-3 sm:pt-4">
              <button
                type="button"
                onClick={handleBack}
                aria-label="前の画面に戻る"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-bold transition-[background-color,transform] hover:bg-[color:rgba(var(--overlay-rgb),0.06)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F87] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)] motion-reduce:transition-none"
                style={{ borderColor: BORDER, color: INK }}
              >
                <span aria-hidden="true" className="text-[16px] leading-none">←</span>
                <span>戻る</span>
              </button>
            </div>
          )}
          {children}
        </>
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
        toast("パスワードを変更しました。新しいパスワードで再ログインしてください。", "success");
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
            <label htmlFor="current-password" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              現在のパスワード（初期パスワード）
            </label>
            <input
              id="current-password"
              autoComplete="current-password"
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
            <label htmlFor="new-password" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              新しいパスワード
            </label>
            <input
              id="new-password"
              autoComplete="new-password"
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
            <label htmlFor="confirm-password" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              新しいパスワード（確認）
            </label>
            <input
              id="confirm-password"
              autoComplete="new-password"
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
            style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
            disabled={isPending}
          >
            {isPending ? "変更中..." : "パスワードを変更する"}
          </button>
        </form>
      </div>
    </div>
  );
}
