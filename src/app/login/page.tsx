"use client";

import Link from "next/link";
import { useEffect, useState, Suspense } from "react";
import { signIn, getSession } from "next-auth/react";
import { useMockStore } from "@/lib/mock-store/provider";
import { toast } from "@/components/ui/toaster";
import { INK, PINK, headingEn, DARK, ACCENT } from "@/lib/theme";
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

const inputStyle = {
  background: "var(--surface-2)",
  border: "1px solid rgba(var(--overlay-rgb),0.12)",
  color: "var(--ink)",
} as const;

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const { state, signInAs, prepareForNavigation } = useMockStore();
  const [role, setRole] = useState<Role>("player");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [devOpen, setDevOpen] = useState(false);
  const { locale, t } = useI18n();

  async function handleLogin(loginEmail: string, loginPassword: string) {
    const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl");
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
      // この直後にページを再読込するため、旧ページへの再取得通知は送らない。
      session = await getSession({ broadcast: false });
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
    // WebKitはpagehideより先に旧ページのfetchを中断するため、遷移前に同期を停止する。
    prepareForNavigation();
    toast(locale === "en" ? "Logged in successfully" : "ログインしました", "success");
    // replace でログイン画面を履歴に残さない。戻るでログイン画面に戻り、ログアウトしたように見えるのを防ぐ。
    window.location.replace(redirectTo);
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
      <header
        className="border-b"
        style={{
          borderColor: "rgba(var(--overlay-rgb),0.10)",
          background: "color-mix(in srgb, var(--canvas) 95%, transparent)",
        }}
      >
        <div className="mx-auto flex h-14 max-w-[1080px] items-center justify-between px-4 lg:h-[68px] lg:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-[0.08em]"
              style={{
                borderColor: "rgba(var(--overlay-rgb),0.12)",
                background: "var(--surface-5)",
                color: INK,
              }}
            >
              PB
            </span>
            <div className="text-[9px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              POKER BANANA
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeMenu />
            <LanguageMenu />
          </div>
        </div>
      </header>

      {/* Page Content */}
      <div className="mx-auto max-w-[460px] px-5 pt-10 pb-16">
        {/* H1 */}
        <h1
          style={{
            ...headingEn,
            color: INK,
            fontSize: "clamp(32px, 10vw, 48px)",
          }}
        >
          {t("login")}
        </h1>

        {/* Description */}
        <p
          className="mt-3 text-[13px] leading-7"
          style={{ color: INK, opacity: 0.72 }}
        >
          {t("login_desc")}
        </p>

        {/* Login Form */}
        <form onSubmit={onSubmit} className="mt-8 space-y-5">
          {/* Email */}
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-[11px] font-bold"
              style={{ opacity: 0.6 }}
            >
              {t("email")}
            </label>
            <input
              disabled={!hydrated}
              id="login-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              className="h-[54px] w-full rounded-[6px] px-4 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
              style={inputStyle}
              placeholder="email@example.com"
            />
          </div>

          {/* Password */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <label
                htmlFor="login-password"
                className="text-[11px] font-bold"
                style={{ opacity: 0.6 }}
              >
                {t("password")}
              </label>
              <Link
                href="/forgot-password"
                className="inline-flex min-h-6 items-center text-[12px] font-bold underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:underline"
                style={{ color: PINK }}
              >
                パスワードを忘れた方
              </Link>
            </div>
            <div className="relative">
              <input
                disabled={!hydrated}
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                className="h-[54px] w-full rounded-[6px] px-4 pr-14 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                style={inputStyle}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "入力内容を隠す" : "入力内容を表示"}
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

          {/* Error */}
          {error && (
            <p
              id="login-error"
              className="text-[12px] font-bold"
              style={{ color: "#dc1e32" }}
              role="alert"
            >
              {error}
            </p>
          )}

          {/* Login Button */}
          <button
            type="submit"
            disabled={!hydrated || loading}
            className="flex h-[54px] w-full items-center justify-center rounded-full text-[14px] font-black tracking-[0.06em] transition-all hover:opacity-90 active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[color:var(--accent)] disabled:opacity-50"
            style={{ background: ACCENT, color: DARK }}
          >
            {loading
              ? locale === "en"
                ? "LOGGING IN..."
                : "ログイン中..."
              : t("login").toUpperCase()}
          </button>
        </form>

        {/* Sign up CTA */}
        <div className="mt-8 text-center">
          <p className="text-[13px]" style={{ color: INK, opacity: 0.6 }}>
            {t("new_here_desc")}
          </p>
          <Link
            href="/signup"
            className="mt-2 inline-flex min-h-6 items-center text-[14px] font-black underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2"
            style={{ color: PINK }}
          >
            新規登録する
          </Link>
        </div>

        {/* Back to top */}
        <div className="mt-8 text-center">
          <Link
            href="/"
            className="inline-flex min-h-6 items-center text-[12px] font-bold focus-visible:outline-none focus-visible:ring-2"
            style={{ color: PINK }}
          >
            {t("back_to_top")}
          </Link>
        </div>

        {/* Dev-only test accounts */}
        {SHOW_DEMO_ACCOUNTS && (
          <div className="mt-10">
            <button
              type="button"
              onClick={() => setDevOpen((prev) => !prev)}
              className="flex w-full items-center justify-between rounded-[6px] px-4 py-3 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
              style={{
                background: "rgba(var(--overlay-rgb),0.04)",
                border: "1px solid rgba(var(--overlay-rgb),0.08)",
                color: INK,
                opacity: 0.7,
              }}
            >
              <span>開発用テストログイン</span>
              <span
                className="inline-block transition-transform"
                style={{ transform: devOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              >
                ▼
              </span>
            </button>

            {devOpen && (
              <div className="mt-3 space-y-4">
                <div className="text-[11px] font-bold" style={{ color: INK, opacity: 0.7 }}>
                  {t("demo_accounts_desc")}
                </div>

                {/* Role tabs */}
                <div className="flex gap-2">
                  {ROLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRole(opt.value)}
                      className="flex-1 rounded-full border py-2.5 text-center transition-all cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                      style={{
                        borderColor:
                          role === opt.value
                            ? "var(--accent)"
                            : "rgba(var(--overlay-rgb),0.12)",
                        background:
                          role === opt.value
                            ? "rgba(250,204,21,0.15)"
                            : "transparent",
                        color:
                          role === opt.value ? "var(--accent-ink)" : INK,
                      }}
                    >
                      {opt.labelEn !== getRoleLabel(opt) && (
                        <div
                          className="text-[10px] font-black tracking-[0.14em]"
                          data-no-translate
                        >
                          {opt.labelEn}
                        </div>
                      )}
                      <div className="text-[11px] font-bold">
                        {getRoleLabel(opt)}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Account list */}
                <div className="space-y-2">
                  {DEMO_ACCOUNTS[role].map((account) => (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => quickSignIn(account.email)}
                      className="w-full rounded-[8px] border p-3.5 text-left transition-all cursor-pointer hover:border-[color:var(--accent)]/60 hover:bg-[color:rgba(var(--overlay-rgb),0.06)] active:scale-98 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
                      style={{
                        borderColor: "rgba(var(--overlay-rgb),0.12)",
                        background: "rgba(var(--overlay-rgb),0.03)",
                      }}
                    >
                      <div className="truncate text-[13px] font-black text-[color:var(--ink)]">
                        {account.name}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[color:var(--ink-3)]">
                        {account.email}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
