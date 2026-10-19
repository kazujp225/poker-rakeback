"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "@/components/ui/toaster";
import { z } from "zod";
import {
  flatten,
  zEmail,
  zPassword,
  zScreenName,
  zPassportName,
} from "@/lib/validations/common";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY, ACCENT } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { sanitizeSameOriginPath } from "@/lib/auth/safe-callback-url";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { KeyConsentChecklist, allKeyItemsChecked } from "@/components/terms/consent-checklist";

const signupSchema = z
  .object({
    screenName: zScreenName,
    realNameAlpha: zPassportName,
    email: zEmail,
    password: zPassword,
    passwordConfirmation: z.string().min(1, "確認用パスワードを入力してください"),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "パスワードが一致しません",
  });

type FieldConfig = {
  key: "screenName" | "realNameAlpha" | "email" | "password" | "passwordConfirmation";
  labelKey: string;
  labelEn: string;
  type?: string;
  placeholderKey?: string;
  placeholderStatic?: string;
  helpKey?: string;
  autoComplete?: string;
  transform?: (v: string) => string;
};

const FIELDS: FieldConfig[] = [
  { key: "screenName", labelKey: "screen_name", labelEn: "HANDLE NAME", placeholderStatic: "taro_poker" },
  { key: "realNameAlpha", labelKey: "real_name", labelEn: "本名（パスポート表記・英字）", placeholderStatic: "TARO YAMADA", autoComplete: "name" },
  { key: "email", labelKey: "email", labelEn: "EMAIL", type: "email", placeholderStatic: "taro@example.com", autoComplete: "email" },
  { key: "password", labelKey: "password", labelEn: "PASSWORD", type: "password", placeholderStatic: "6文字以上", autoComplete: "new-password" },
  { key: "passwordConfirmation", labelKey: "password_confirmation", labelEn: "CONFIRM PASSWORD", type: "password", placeholderStatic: "もう一度入力", autoComplete: "new-password" },
];

type DemoRole = "player" | "shop_staff" | "admin";

const ROLE_OPTIONS: { value: DemoRole; labelEn: string }[] = [
  { value: "player", labelEn: "プレイヤー" },
  { value: "shop_staff", labelEn: "店舗スタッフ" },
  { value: "admin", labelEn: "管理者" },
];

const DEMO_ACCOUNTS: Record<DemoRole, { name: string; email: string }[]> = {
  player: [
    { name: "taro_poker", email: "taro@example.com" },
    { name: "hanako_aces", email: "hanako@example.com" },
    { name: "kenta_bluff", email: "kenta@example.com" },
    { name: "new_player", email: "newbie@example.com" },
  ],
  shop_staff: [
    { name: "Solaire スタッフ", email: "staff@example.com" },
    { name: "MCC スタッフ", email: "mcc_staff@example.com" },
  ],
  admin: [
    { name: "システム管理者", email: "admin@example.com" },
  ],
};

// デモアカウントは本番DBに存在せず、あってもログインを拒否される。
// 開発環境でのみ表示する。
const SHOW_DEMO_ACCOUNTS = process.env.NODE_ENV !== "production";

export default function SignupPage() {
  const { locale, t } = useI18n();
  const [demoRole, setDemoRole] = useState<DemoRole>("player");
  const alreadyHaveAccount = t("already_have_account");
  const alreadyHaveAccountKicker =
    locale === "en" ? "ALREADY HAVE AN ACCOUNT?" : locale === "ja" ? "既にアカウントをお持ちの方" : alreadyHaveAccount.toUpperCase();
  const loginKicker =
    alreadyHaveAccountKicker.trim().toLocaleLowerCase() === alreadyHaveAccount.trim().toLocaleLowerCase()
      ? null
      : alreadyHaveAccountKicker;

  const [visiblePasswords, setVisiblePasswords] = useState<Partial<Record<FieldConfig["key"], boolean>>>({});
  const [values, setValues] = useState({
    screenName: "",
    realNameAlpha: "",
    email: "",
    password: "",
    passwordConfirmation: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [serverError, setServerError] = useState("");
  // 会員限定特典・Banana Point利用規約の重要事項（6項目）への同意
  const [consents, setConsents] = useState<string[]>([]);
  const [consentError, setConsentError] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const router = useRouter();

  function updateField(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function submitSignup() {
    setServerError("");

    const parsed = signupSchema.safeParse(values);
    const consentOk = allKeyItemsChecked(consents);
    setConsentError(consentOk ? "" : "重要事項をすべて確認し、チェックしてください");
    if (!parsed.success) {
      setErrors(flatten(parsed.error));
      return;
    }
    setErrors({});
    if (!consentOk) return;
    setLoading(true);

    try {
      const formData = new FormData();
      formData.set("email", values.email);
      formData.set("screenName", values.screenName.trim());
      formData.set("realNameAlpha", parsed.data.realNameAlpha);
      formData.set("password", values.password);
      formData.set("consents", JSON.stringify(consents));

      const { registerPlayer } = await import("@/lib/actions/auth");
      const result = await registerPlayer(formData);

      if (!result.success) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        setServerError(result.error);
        return;
      }

      // 登録直後の短時間チケットでログインし、そのままオンボーディングへ進む。
      // 特典ページから来たときは、オンボーディングのあとにその特典へ戻れるよう next を引き継ぐ。
      const signInResult = await signIn("credentials", { loginTicket: result.loginTicket, redirect: false }).catch(() => null);
      const next = sanitizeSameOriginPath(new URLSearchParams(window.location.search).get("next"));
      const onboardingPath = next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
      window.location.href = signInResult && !signInResult.error ? onboardingPath : "/login";
    } catch {
      setServerError(t("registration_error"));
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitSignup();
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--canvas) 95%, transparent)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}>
              PB
            </span>
            <div>
              <div className="hidden whitespace-nowrap text-[9px] font-black tracking-[0.18em] min-[380px]:block" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 18 }}>signup.</div>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeMenu />
            <LanguageMenu />
            <Link
              href="/login"
              className="whitespace-nowrap rounded-full border px-3 py-1.5 text-[11px] font-black tracking-[0.1em] min-[380px]:px-4"
              style={{ borderColor: BORDER, color: INK }}
            >
              {t("login")}
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: SURFACE_MUTED, color: INK }}
          >
            STEP 1 — SIGN UP
          </span>
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            ENTRY.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            ハンドルネーム・パスポート表記の本名・メールアドレス・ログイン用パスワードを設定します。登録するとすぐにログインできます。
          </p>
        </div>

        {/* Stepper */}
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {[t("step_pre_reg"), t("step_promo"), t("step_card")].map((step, i) => (
            <div key={step} className="flex items-center gap-2">
              {i > 0 && <div className="h-px w-4" style={{ background: "rgba(var(--overlay-rgb),0.05)" }} />}
              <span
                className="inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black tracking-[0.06em]"
                style={{
                  background: i === 0 ? SURFACE_SECONDARY : "transparent",
                  color: i === 0 ? "var(--ink)" : "var(--ink-4)",
                  border: `1px solid ${i === 0 ? "rgba(var(--overlay-rgb),0.15)" : "rgba(var(--overlay-rgb),0.05)"}`,
                }}
              >
                {step}
              </span>
            </div>
          ))}
        </div>

        {/* Form Card */}
        <form onSubmit={onSubmit} noValidate>
          <div
            className="overflow-hidden rounded-[6px] border"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-2">
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                  {t("reg_form")}
                </div>
                <div className="text-phrase mt-1 text-pretty text-[13px] font-bold" style={{ opacity: 0.6 }}>
                  ログインに必要な情報を入力してください
                </div>
              </div>
            </div>

            <div className="px-4 pb-5">
              {FIELDS.map((field) => {
                const hasError = !!errors[field.key];
                const isFocused = focusedField === field.key;
                const placeholder = field.placeholderKey ? t(field.placeholderKey) : (field.placeholderStatic ?? "");
                const help = field.helpKey ? t(field.helpKey) : undefined;
                const isPassword = field.type === "password";
                const showPassword = isPassword && Boolean(visiblePasswords[field.key]);

                return (
                  <div key={field.key} className="mt-4 first:mt-2">
                    <label htmlFor={`signup-${field.key}`} className="mb-1.5 block">
                      <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: hasError ? "#dc1e32" : PINK }}>
                        {field.labelEn}
                      </span>
                    </label>
                    <div className="relative">
                    <input
                      disabled={!hydrated}
                      id={`signup-${field.key}`}
                      type={showPassword ? "text" : (field.type ?? "text")}
                      autoComplete={field.autoComplete}
                      value={values[field.key]}
                      onChange={(e) => updateField(field.key, field.transform ? field.transform(e.target.value) : e.target.value)}
                      onFocus={() => setFocusedField(field.key)}
                      onBlur={() => setFocusedField(null)}
                      placeholder={placeholder}
                      required
                      aria-invalid={hasError}
                      aria-describedby={hasError ? `${field.key}-error` : undefined}
                      className={`w-full rounded-[3px] border px-4 py-3 text-[15px] font-bold outline-none transition-colors${isPassword ? " pr-14" : ""}`}
                      style={{
                        borderColor: hasError ? "#dc1e32" : isFocused ? ACCENT : "rgba(var(--overlay-rgb),0.05)",
                        background: hasError ? "rgba(220,30,50,0.08)" : isFocused ? "rgba(232,25,44,0.04)" : "color-mix(in srgb, var(--surface-3) 60%, transparent)",
                        color: INK,
                      }}
                    />
                    {isPassword && (
                      <button
                        type="button"
                        onClick={() => setVisiblePasswords((current) => ({ ...current, [field.key]: !current[field.key] }))}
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
                    )}
                    </div>
                    {hasError && (
                      <p id={`${field.key}-error`} className="mt-1 text-[11px] font-bold" style={{ color: "#dc1e32" }}>
                        {errors[field.key]}
                      </p>
                    )}
                    {help && !hasError && (
                      <p className="mt-1 text-[11px]" style={{ color: INK, opacity: 0.45 }}>
                        {help}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5">
            <KeyConsentChecklist
              checked={consents}
              onChange={(next) => {
                setConsents(next);
                if (allKeyItemsChecked(next)) setConsentError("");
              }}
              disabled={!hydrated || loading}
              error={consentError}
            />
          </div>

          {serverError && (
            <p className="mt-3 text-[12px] font-bold" style={{ color: "#dc1e32" }}>{serverError}</p>
          )}

          {/* Submit */}
          <div className="mt-5 flex justify-center">
            <button
              type="submit"
              disabled={!hydrated || loading}
              className="min-h-12 px-8 inline-flex items-center justify-center rounded-full border text-[11px] font-black tracking-[0.1em] transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
              style={{ background: ACCENT, color: DARK, borderColor: BORDER }}
            >
              {loading ? "作成中..." : "同意してアカウントを作成"}
            </button>
          </div>
        </form>

        {SHOW_DEMO_ACCOUNTS && (
          <>
          {/* ─── テスト用アカウントワンタップ選択UI (スクショ完全同一UI) ─── */}
          <div className="mt-8 mb-6 border-t pt-6 border-[color:rgba(var(--overlay-rgb),0.1)]">
            <div className="mb-3 text-[11px] font-bold text-[color:var(--accent-ink)]">
              タップで即自動入力・テストアカウント（パスワード: password123）
            </div>
            <div className="mb-3 flex gap-2">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDemoRole(opt.value)}
                  className="flex-1 rounded-full border py-2.5 text-center transition-all shadow"
                  style={{
                    borderColor: demoRole === opt.value ? "var(--accent)" : "rgba(var(--overlay-rgb),0.1)",
                    background: demoRole === opt.value ? SURFACE_SECONDARY : "color-mix(in srgb, var(--surface-2) 60%, transparent)",
                    color: INK,
                  }}
                >
                  <div className="text-[12px] font-black">{opt.labelEn}</div>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {DEMO_ACCOUNTS[demoRole].map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={async () => {
                    updateField("screenName", account.name);
                    updateField("email", account.email);
                    updateField("password", "password123");
                    updateField("passwordConfirmation", "password123");

                    const signInResult = await signIn("credentials", {
                      email: account.email,
                      password: "password123",
                      redirect: false,
                    }).catch(() => null);

                    if (!signInResult || signInResult.error) {
                      toast(
                        `「${account.name}」でログインできませんでした。開発用のシードデータを投入してください`,
                        "danger",
                      );
                      return;
                    }

                    // プレイヤーのみチュートリアルへ、それ以外は直接ダッシュボードへ
                    if (demoRole === "player") {
                      toast(`「${account.name}」でログイン・チュートリアルへ移動します`, "success");
                      router.push("/onboarding");
                    } else if (demoRole === "shop_staff") {
                      toast(`「${account.name}」でログインしました`, "success");
                      router.push("/shop/dashboard");
                    } else {
                      toast(`「${account.name}」でログインしました`, "success");
                      router.push("/admin/dashboard");
                    }
                  }}
                  className="w-full rounded-[6px] border p-3.5 text-left transition-all hover:border-yellow-400/60 hover:bg-[color:rgba(var(--overlay-rgb),0.05)] active:scale-99 flex items-center justify-between"
                  style={{ borderColor: "rgba(var(--overlay-rgb),0.12)", background: "color-mix(in srgb, var(--surface-3) 60%, transparent)" }}
                >
                  <div>
                    <div className="truncate text-[13px] font-black text-[color:var(--ink)]">{account.name}</div>
                    <div className="mt-0.5 truncate text-[11px] font-mono text-[color:var(--ink-3)]">
                      {account.email}
                    </div>
                  </div>
                  <div className="text-[10px] font-extrabold text-[color:var(--accent-ink)] border border-yellow-400/40 bg-yellow-400/10 px-2.5 py-1 rounded-full shrink-0">
                    {demoRole === "player" ? "即チュートリアルへ ›" : "ログインしてダッシュボードへ ›"}
                  </div>
                </button>
              ))}
            </div>
          </div>
          </>
        )}

        {/* Login CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          {/* キッカーは翻訳ブリッジの置換対象から外す。見出しと同文になる言語では出さない（/login と同じ扱い）。 */}
          {loginKicker && (
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }} data-no-translate>
              {loginKicker}
            </div>
          )}
          <p className="mt-2 text-[14px] font-bold">{t("already_have_account")}</p>
          <Link
            href="/login"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: "var(--surface-1)", color: "var(--ink)", borderColor: BORDER }}
          >
            {t("login")}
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
