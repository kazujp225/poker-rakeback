"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, Suspense } from "react";
import { signIn, getSession } from "next-auth/react";
import { useMockStore } from "@/lib/mock-store/provider";
import { GoogleButton } from "@/components/auth/google-button";
import { toast } from "@/components/ui/toaster";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY, DARK, ACCENT } from "@/lib/theme";
import type { Role } from "@/lib/types/role";
import { useI18n } from "@/lib/i18n";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { sanitizeSameOriginPath } from "@/lib/auth/safe-callback-url";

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

// デモ即ログインは本番では絶対に使えない。
// サーバー側の認証は NODE_ENV=production のときデモ経路を無効化し、
// さらに固定デモメール(LOCAL_DEMO_USERS)を常に拒否する（監査 I-02）。
// UIだけ残すと「パスワード文字列の露出」と「押しても必ず失敗するボタン」に
// なるため、本番ビルドでは丸ごと出さない。
// NODE_ENV はビルド時にインライン化されるので、本番ビルドでは常に false になる。
const SHOW_DEMO_ACCOUNTS = process.env.NODE_ENV !== "production";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const { state, signInAs } = useMockStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl");
  const [role, setRole] = useState<Role>("player");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { locale, t } = useI18n();

  async function handleLogin(loginEmail: string, loginPassword: string) {
    setLoading(true);
    setError("");

    // signIn を試みる。認証情報エラー(result.error)は明示的に検出し、
    // Safari等のネットワーク例外(Load failed)は throw されるので握りつぶして
    // 後段の getSession() で「実際にセッションが張れたか」を最終判定する。
    let credentialError = false;
    try {
      const result = await signIn("credentials", {
        email: loginEmail,
        password: loginPassword,
        redirect: false,
      });
      if (result?.error) credentialError = true;
    } catch {
      // ネットワーク/CSRF例外。ここでは失敗確定にせず、下でセッションを確認する。
    }

    // 実際のセッションを確認（Safariで signIn が Load failed でも Cookie が
    // 張れているケース、逆に成功表示だけで未ログインのケースを正しく判定する）。
    let session = null as Awaited<ReturnType<typeof getSession>>;
    try {
      session = await getSession();
    } catch {
      session = null;
    }

    if (!session?.user) {
      // ここで初めて失敗確定。嘘の「ログインしました」は出さない。
      setError(
        credentialError
          ? "メールアドレスまたはパスワードが正しくありません"
          : "ログインに失敗しました。通信環境を確認してもう一度お試しください",
      );
      setLoading(false);
      return;
    }

    // ── ここから成功。実セッションのユーザーでモックストアも更新 ──
    const sUser = session.user as { id: string; role: Role; scopeId?: string };
    if (sUser.role === "player") {
      signInAs({ role: "player", playerId: sUser.id });
    } else if (sUser.role === "shop_staff") {
      signInAs({ role: "shop_staff", staffId: sUser.id, roomId: sUser.scopeId ?? "" });
    } else if (sUser.role === "admin") {
      signInAs({ role: "admin", adminId: sUser.id });
    }

    const redirectTo = sanitizeSameOriginPath(callbackUrl) ?? ROLE_REDIRECT[sUser.role];
    toast(locale === "en" ? "Logged in successfully" : "ログインしました", "success");
    window.location.href = redirectTo;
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
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--canvas) 95%, transparent)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4 lg:h-[68px] lg:max-w-[1080px] lg:px-6">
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
            <ThemeMenu />
            <LanguageMenu />
            <Link
              href="/signup"
              className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
              style={{ borderColor: BORDER, color: INK }}
            >
              {t("register_button")}
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16 lg:max-w-[1080px] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:grid-rows-[auto_auto_1fr] lg:items-start lg:gap-x-16 lg:gap-y-6 lg:px-6 lg:pt-16">
        {/* Hero */}
        <div className="mb-8 lg:col-start-1 lg:row-start-1 lg:mb-0 lg:pt-2">
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            LOG IN.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            {t("login_desc")}
          </p>
        </div>

        {/* 右カラム（lg以上）: ログイン手段をひとまとめにする */}
        <div className="lg:col-start-2 lg:row-start-1 lg:row-span-3">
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
                <label htmlFor="login-email" className="text-[11px] font-bold block mb-1.5" style={{ opacity: 0.6 }}>
                  {t("email")}
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                  className="min-h-12 w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none focus-visible:ring-2"
                  style={{ borderColor: BORDER, background: "transparent", color: INK }}
                  placeholder="email@example.com"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="text-[11px] font-bold block mb-1.5" style={{ opacity: 0.6 }}>
                  {t("password")}
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "login-error" : undefined}
                    className="min-h-12 w-full rounded-[3px] border px-4 py-3 pr-14 text-[14px] outline-none focus-visible:ring-2"
                    style={{ borderColor: BORDER, background: "transparent", color: INK }}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-1 flex min-w-11 items-center justify-center rounded focus-visible:outline-none focus-visible:ring-2"
                    style={{ color: INK, opacity: 0.65 }}
                  >
                    {showPassword ? (
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7M9.9 4.2A10.8 10.8 0 0112 4c5.5 0 9 6 9 6a17.7 17.7 0 01-2.1 2.8M6.6 6.6C4.3 8.2 3 10 3 10s3.5 6 9 6a9.7 9.7 0 004.1-.9" />
                      </svg>
                    ) : (
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
                        <circle cx="12" cy="12" r="2.5" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              <div className="text-right">
                <Link
                  href="/forgot-password"
                  className="inline-flex min-h-11 items-center text-[12px] font-bold underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:underline"
                  style={{ color: PINK }}
                >
                  パスワードを忘れた方
                </Link>
              </div>
              {error && (
                <p id="login-error" className="text-[12px] font-bold" style={{ color: "#dc1e32" }} role="alert">{error}</p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-full border text-[13px] font-black tracking-[0.1em] transition-colors disabled:opacity-50"
                style={{ background: ACCENT, color: DARK, borderColor: BORDER }}
              >
                {loading ? (locale === "en" ? "LOGGING IN..." : "ログイン中...") : t("login").toUpperCase()}
              </button>
            </div>
          </div>
        </form>

        {/* Google で続ける（ログイン / 新規登録 共通） */}
        <div className="mb-6">
          <div className="mb-3 flex items-center gap-3" aria-hidden="true">
            <div className="h-px flex-1" style={{ background: "rgba(var(--overlay-rgb),0.1)" }} />
            <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: INK, opacity: 0.4 }}>
              OR
            </span>
            <div className="h-px flex-1" style={{ background: "rgba(var(--overlay-rgb),0.1)" }} />
          </div>
          <GoogleButton />
        </div>

        {SHOW_DEMO_ACCOUNTS && (
        <div className="mb-4">
          <div className="mb-3 text-[11px] font-bold" style={{ color: INK, opacity: 0.5 }}>
            {t("demo_accounts_desc")}
          </div>
          <div className="mb-3 flex gap-2">
            {ROLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRole(opt.value)}
                className="flex-1 rounded-full border py-2.5 text-center transition-all cursor-pointer active:scale-95"
                style={{
                  borderColor: role === opt.value ? "var(--accent)" : "rgba(var(--overlay-rgb),0.12)",
                  background: role === opt.value ? "rgba(250,204,21,0.15)" : "transparent",
                  color: role === opt.value ? "var(--accent-ink)" : INK,
                }}
              >
                {opt.labelEn !== getRoleLabel(opt) && (
                  <div className="text-[10px] font-black tracking-[0.14em]" data-no-translate>
                    {opt.labelEn}
                  </div>
                )}
                <div className="text-[11px] font-bold">{getRoleLabel(opt)}</div>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {DEMO_ACCOUNTS[role].map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => quickSignIn(account.email)}
                className="w-full rounded-[8px] border p-3.5 text-left transition-all cursor-pointer hover:border-[color:var(--accent)]/60 hover:bg-[color:rgba(var(--overlay-rgb),0.06)] active:scale-98"
                style={{ borderColor: "rgba(var(--overlay-rgb),0.12)", background: "rgba(var(--overlay-rgb),0.03)" }}
              >
                <div className="truncate text-[13px] font-black text-[color:var(--ink)]">{account.name}</div>
                <div className="mt-0.5 truncate text-[11px] text-[color:var(--ink-3)]">
                  {account.email}
                </div>
              </button>
            ))}
          </div>
        </div>
        )}
        </div>

        {/* Sign up CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center lg:col-start-1 lg:row-start-2 lg:mt-0 lg:text-left"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            NEW HERE?
          </div>
          <p className="mt-2 text-[14px] font-bold">{t("new_here_desc")}</p>
          <Link
            href="/signup"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: ACCENT, color: DARK, borderColor: BORDER }}
          >
            {locale === "en" ? "SIGN UP" : "新規登録"}
          </Link>
        </div>

        {/* Footer link */}
        <div className="mt-8 text-center lg:col-start-1 lg:row-start-3 lg:mt-0 lg:text-left">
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
