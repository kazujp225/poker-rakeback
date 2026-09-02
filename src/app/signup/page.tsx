"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "@/components/ui/toaster";
import { z } from "zod";
import {
  flatten,
  zEmail,
  zPassword,
  zScreenName,
} from "@/lib/validations/common";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY, ACCENT } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { GoogleButton } from "@/components/auth/google-button";

const signupSchema = z
  .object({
    screenName: zScreenName,
    email: zEmail,
    password: zPassword,
    passwordConfirmation: z.string().min(1, "確認用パスワードを入力してください"),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "パスワードが一致しません",
  });

type FieldConfig = {
  key: "screenName" | "email" | "password" | "passwordConfirmation";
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

  const [values, setValues] = useState({
    screenName: "",
    email: "",
    password: "",
    passwordConfirmation: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [verificationEmail, setVerificationEmail] = useState("");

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

  async function requestVerification() {
    setServerError("");

    const parsed = signupSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(flatten(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const formData = new FormData();
      formData.set("email", values.email);
      formData.set("screenName", values.screenName.trim());
      formData.set("password", values.password);

      const { requestPlayerSignupVerification } = await import("@/lib/actions/auth");
      const result = await requestPlayerSignupVerification(formData);

      if (!result.success) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        setServerError(result.error);
        return;
      }

      setVerificationEmail(result.data.email);
      toast("認証メールを送信しました", "success");
    } catch {
      setServerError(t("registration_error"));
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await requestVerification();
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: BORDER, background: "color-mix(in srgb, var(--canvas) 95%, transparent)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}>
              PB
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 18 }}>signup.</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeMenu />
            <LanguageMenu />
            <Link
              href="/login"
              className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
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
            ハンドルネーム・メールアドレス・ログイン用パスワードを設定します。メール認証が完了するまでアカウントは有効になりません。
          </p>
        </div>

        {/* Google で新規登録（最短経路） */}
        {!verificationEmail && (
          <div className="mb-8">
            <GoogleButton label="Google で新規登録・ログイン" />
            <p className="mt-2 text-center text-[11px]" style={{ color: INK, opacity: 0.5 }}>
              Googleなら、この後ハンドルネームを決めてすぐ始められます。
            </p>
            <div className="mt-5 flex items-center gap-3" aria-hidden="true">
              <div className="h-px flex-1" style={{ background: "rgba(var(--overlay-rgb),0.1)" }} />
              <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: INK, opacity: 0.4 }}>
                または メールで登録
              </span>
              <div className="h-px flex-1" style={{ background: "rgba(var(--overlay-rgb),0.1)" }} />
            </div>
          </div>
        )}

        {verificationEmail && (
          <section
            className="mb-6 rounded-[6px] border p-5 sm:p-6"
            style={{ borderColor: BORDER, background: "rgba(232,25,44,0.04)" }}
            aria-live="polite"
          >
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              VERIFY YOUR EMAIL
            </p>
            <h2 className="mt-2 text-[22px] font-black">認証メールを確認してください</h2>
            <p className="mt-3 break-all text-[14px] font-bold">{verificationEmail}</p>
            <p className="mt-3 text-[13px] leading-6 opacity-70">
              メール内の認証リンクは30分間有効です。リンクを開くと登録が完了します。
            </p>
            {serverError && (
              <p className="mt-3 text-[12px] font-bold text-[color:var(--tone-danger-ink)]" role="alert">
                {serverError}
              </p>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => void requestVerification()}
                className="min-h-12 rounded-full border px-5 text-[12px] font-black focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
                style={{ borderColor: BORDER, color: INK }}
              >
                {loading ? "送信中..." : "認証メールを再送"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setVerificationEmail("");
                  setServerError("");
                }}
                className="min-h-12 rounded-full px-5 text-[12px] font-black focus-visible:outline-none focus-visible:ring-2"
                style={{ background: SURFACE_SECONDARY, color: INK }}
              >
                入力内容を修正
              </button>
            </div>
          </section>
        )}

        {/* Stepper */}
        <div className={verificationEmail ? "hidden" : "mb-6 flex items-center gap-2"}>
          {[t("step_pre_reg"), t("step_promo"), t("step_card")].map((step, i) => (
            <div key={step} className="flex items-center gap-2">
              {i > 0 && <div className="h-px w-4" style={{ background: "rgba(var(--overlay-rgb),0.05)" }} />}
              <span
                className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black tracking-[0.06em]"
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
        <form onSubmit={onSubmit} noValidate className={verificationEmail ? "hidden" : undefined}>
          <div
            className="overflow-hidden rounded-[6px] border"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <div className="flex items-center justify-between px-5 pt-5 pb-2">
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                  {t("reg_form")}
                </div>
                <div className="mt-1 text-[13px] font-bold" style={{ opacity: 0.6 }}>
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

                return (
                  <div key={field.key} className="mt-4 first:mt-2">
                    <label htmlFor={`signup-${field.key}`} className="mb-1.5 block">
                      <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: hasError ? "#dc1e32" : PINK }}>
                        {field.labelEn}
                      </span>
                    </label>
                    <input
                      id={`signup-${field.key}`}
                      type={field.type ?? "text"}
                      autoComplete={field.autoComplete}
                      value={values[field.key]}
                      onChange={(e) => updateField(field.key, field.transform ? field.transform(e.target.value) : e.target.value)}
                      onFocus={() => setFocusedField(field.key)}
                      onBlur={() => setFocusedField(null)}
                      placeholder={placeholder}
                      required
                      aria-invalid={hasError}
                      aria-describedby={hasError ? `${field.key}-error` : undefined}
                      className="w-full rounded-[3px] border px-4 py-3 text-[15px] font-bold outline-none transition-colors"
                      style={{
                        borderColor: hasError ? "#dc1e32" : isFocused ? ACCENT : "rgba(var(--overlay-rgb),0.05)",
                        background: hasError ? "rgba(220,30,50,0.08)" : isFocused ? "rgba(232,25,44,0.04)" : "color-mix(in srgb, var(--surface-3) 60%, transparent)",
                        color: INK,
                      }}
                    />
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

          {serverError && (
            <p className="mt-3 text-[12px] font-bold" style={{ color: "#dc1e32" }}>{serverError}</p>
          )}

          {/* Submit */}
          <div className="mt-5 flex justify-center">
            <button
              type="submit"
              disabled={loading}
              className="min-h-12 px-8 inline-flex items-center justify-center rounded-full border text-[11px] font-black tracking-[0.1em] transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
              style={{ background: ACCENT, color: DARK, borderColor: BORDER }}
            >
              {loading ? "認証メールを送信中..." : "認証メールを送信"}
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
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            {locale === "en" ? "ALREADY HAVE AN ACCOUNT?" : locale === "ja" ? "既にアカウントをお持ちの方" : t("already_have_account").toUpperCase()}
          </div>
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
