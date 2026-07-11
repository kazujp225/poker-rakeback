"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, Suspense } from "react";
import { signIn } from "next-auth/react";
import { toast } from "@/components/ui/toaster";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY } from "@/lib/theme";
import type { Role } from "@/lib/types/role";
import { useI18n } from "@/lib/i18n";
import { LanguageMenu } from "@/components/language-menu";

const ROLE_OPTIONS: { value: Role; label: string; labelEn: string }[] = [
  { value: "player", label: "プレイヤー", labelEn: "PLAYER" },
  { value: "shop_staff", label: "店舗スタッフ", labelEn: "SHOP" },
  { value: "admin", label: "管理者", labelEn: "ADMIN" },
];

const DEMO_ACCOUNTS: Record<Role, { email: string; name: string; detail?: string }[]> = {
  player: [
    { email: "taro@example.com", name: "taro_poker", detail: "tier3 (稼働可)" },
    { email: "hanako@example.com", name: "hanako_aces", detail: "tier2_approved" },
    { email: "kenta@example.com", name: "kenta_bluff", detail: "tier2_applied" },
    { email: "newbie@example.com", name: "new_player", detail: "tier1 (仮登録)" },
  ],
  shop_staff: [
    { email: "staff@metrocard.ph", name: "Metro Card Club" },
    { email: "staff@solaire.ph", name: "Solaire Poker Room" },
    { email: "staff@rwm.ph", name: "Resorts World Manila" },
  ],
  admin: [
    { email: "admin@example.com", name: "管理者 一郎" },
  ],
};

const ROLE_REDIRECT: Record<Role, string> = {
  player: "/player/home",
  admin: "/admin/dashboard",
  shop_staff: "/shop/dashboard",
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl");
  const [role, setRole] = useState<Role>("player");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showDemoAccounts, setShowDemoAccounts] = useState(false);
  const { locale, t } = useI18n();
  const canUseDemoAccounts = process.env.NODE_ENV !== "production";

  async function handleLogin(loginEmail: string, loginPassword: string) {
    setLoading(true);
    setError("");

    try {
      const result = await signIn("credentials", {
        email: loginEmail,
        password: loginPassword,
        redirect: false,
      });

      if (result?.error) {
        setError(locale === "en" ? "Incorrect email or password" : "メールアドレスまたはパスワードが正しくありません");
        setLoading(false);
        return;
      }

      let redirectTo = "/login";
      try {
        let session = null;
        for (let i = 0; i < 5; i++) {
          const res = await fetch("/api/auth/session");
          session = await res.json();
          if (session?.user) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 150));
        }

        const sessionRole = session?.user?.role as Role | undefined;
        if (sessionRole && ROLE_REDIRECT[sessionRole]) {
          if (sessionRole === "player" && callbackUrl) {
            redirectTo = callbackUrl;
          } else {
            redirectTo = ROLE_REDIRECT[sessionRole];
          }
        } else {
          const emailLower = (loginEmail || "").toLowerCase();
          if (emailLower.includes("staff")) {
            redirectTo = "/shop/dashboard";
          } else if (emailLower.includes("admin")) {
            redirectTo = "/admin/dashboard";
          } else {
            redirectTo = "/player/home";
          }
        }
      } catch {
        redirectTo = "/player/home";
      }

      toast(locale === "en" ? "Logged in successfully" : "ログインしました", "success");
      router.push(redirectTo);
      router.refresh();
    } catch {
      setError(locale === "en" ? "Failed to log in" : "ログインに失敗しました");
    } finally {
      setLoading(false);
    }
  }

  function quickSignIn(demoEmail: string) {
    handleLogin(demoEmail, "password123");
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    handleLogin(email, password);
  }

  const getRoleLabel = (opt: { label: string; labelEn: string }) => {
    return locale === "en" ? opt.labelEn : opt.label;
  };

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: BORDER, background: "rgba(11,14,17,0.95)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}>
              PB
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 18 }}>login.</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageMenu />
            <Link
              href="/signup"
              className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              SIGN UP
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-8">
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            LOG IN.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            {t("login_desc")}
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={onSubmit}>
          <div
            className="overflow-hidden rounded-[6px] border mb-6"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="px-5 pt-5 pb-2">
              <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                LOGIN
              </div>
            </div>
            <div className="px-5 pb-5 space-y-4">
              <div>
                <label className="text-[11px] font-bold block mb-1.5" style={{ opacity: 0.6 }}>
                  {t("email")}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none"
                  style={{ borderColor: BORDER, background: "transparent", color: INK }}
                  placeholder="email@example.com"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold block mb-1.5" style={{ opacity: 0.6 }}>
                  {t("password")}
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none"
                  style={{ borderColor: BORDER, background: "transparent", color: INK }}
                  placeholder="••••••••"
                />
              </div>
              {error && (
                <p className="text-[12px] font-bold" style={{ color: "#dc1e32" }}>{error}</p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-full border text-[13px] font-black tracking-[0.1em] transition-colors disabled:opacity-50"
                style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
              >
                {loading ? (locale === "en" ? "LOGGING IN..." : "ログイン中...") : t("login").toUpperCase()}
              </button>
            </div>
          </div>
        </form>

        {canUseDemoAccounts && (
          <div className="mb-4 rounded-[6px] border" style={{ borderColor: "rgba(255,255,255,0.08)", background: "transparent" }}>
            <button
              type="button"
              onClick={() => setShowDemoAccounts((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
              style={{ color: INK }}
            >
              <span>
                <span className="block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                  DEV LOGIN
                </span>
                <span className="mt-1 block text-[11px] font-bold" style={{ opacity: 0.55 }}>
                  ローカル確認用の仮ログイン
                </span>
              </span>
              <span className="text-[14px] font-black" style={{ opacity: 0.5 }}>
                {showDemoAccounts ? "−" : "+"}
              </span>
            </button>

            {showDemoAccounts && (
              <div className="border-t px-3 py-3" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                <p className="mb-3 text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                  {t("demo_accounts_desc")}
                </p>
                <div className="flex gap-2 mb-3">
                  {ROLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRole(opt.value)}
                      className="flex-1 rounded-full border py-2 text-center transition-colors"
                      style={{
                        borderColor: role === opt.value ? INK : "rgba(255,255,255,0.08)",
                        background: role === opt.value ? SURFACE_SECONDARY : "transparent",
                        color: role === opt.value ? "#fff" : INK,
                      }}
                    >
                      <div className="text-[10px] font-black tracking-[0.14em]">{opt.labelEn}</div>
                      <div className="mt-0.5 text-[11px] font-bold">{getRoleLabel(opt)}</div>
                    </button>
                  ))}
                </div>
                {DEMO_ACCOUNTS[role].map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    disabled={loading}
                    onClick={() => quickSignIn(account.email)}
                    className="mt-2 w-full rounded-[4px] border p-3 text-left transition-colors first:mt-0 disabled:opacity-50"
                    style={{ borderColor: "rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-black">{account.name}</div>
                        <div className="mt-0.5 truncate text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                          {account.email}
                        </div>
                      </div>
                      {account.detail && (
                        <span
                          className="inline-block shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black tracking-[0.08em]"
                          style={{ background: "rgba(255,255,255,0.06)", color: INK }}
                        >
                          {account.detail}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Sign up CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            NEW HERE?
          </div>
          <p className="mt-2 text-[14px] font-bold">{t("new_here_desc")}</p>
          <Link
            href="/signup"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
          >
            {locale === "en" ? "SIGN UP" : "新規登録"}
          </Link>
        </div>

        {/* Footer link */}
        <div className="mt-8 text-center">
          <Link
            href="/"
            className="text-[12px] font-bold"
            style={{ color: PINK }}
          >
            {t("back_to_top")}
          </Link>
        </div>
      </div>
    </div>
  );
}
