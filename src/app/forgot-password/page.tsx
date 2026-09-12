"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { requestPlayerPasswordReset } from "@/lib/actions/auth";
import { BORDER, INK, PINK, SURFACE_MUTED, headingEn, DARK, ACCENT } from "@/lib/theme";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const formData = new FormData();
    formData.set("email", email);
    const result = await requestPlayerPasswordReset(formData);
    setLoading(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setEmail(result.data.email);
    setSent(true);
  }

  return (
    <div className="min-h-[100dvh] bg-[color:var(--canvas)]" style={{ color: INK }}>
      <header className="border-b" style={{ borderColor: BORDER }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/login" className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full border text-[10px] font-bold" style={{ borderColor: BORDER, background: SURFACE_MUTED }}>
              PB
            </span>
            <span style={{ ...headingEn, fontSize: 18 }}>reset.</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeMenu />
            <LanguageMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[560px] px-4 pb-16 pt-8">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>PASSWORD RESET</p>
        <h1 className="mt-3 text-[34px] font-black leading-tight">パスワードを再設定</h1>
        <p className="mt-3 text-[13px] leading-6 opacity-70">
          プレイヤー登録に使用したメールアドレスへ、30分間有効な再設定リンクを送信します。
        </p>

        {sent ? (
          <section className="mt-8 rounded-[6px] border p-5 sm:p-6" style={{ borderColor: BORDER }} aria-live="polite">
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>EMAIL SENT</p>
            <h2 className="mt-2 text-[20px] font-black">メールを確認してください</h2>
            <p className="mt-3 break-all text-[14px] font-bold">{email}</p>
            <p className="mt-3 text-[13px] leading-6 opacity-70">
              登録済みのアドレスの場合にのみメールが届きます。メール内のリンクから新しいパスワードを設定してください。
            </p>
            <button
              type="button"
              onClick={() => setSent(false)}
              className="mt-5 min-h-12 w-full rounded-full border px-5 text-[12px] font-black focus-visible:outline-none focus-visible:ring-2"
              style={{ borderColor: BORDER }}
            >
              メールアドレスを入力し直す
            </button>
          </section>
        ) : (
          <form onSubmit={submit} className="mt-8 rounded-[6px] border p-5 sm:p-6" style={{ borderColor: BORDER }} noValidate>
            <label htmlFor="reset-email" className="block text-[11px] font-black" style={{ color: PINK }}>
              メールアドレス
            </label>
            <input
              disabled={!hydrated}
              id="reset-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "reset-email-error" : "reset-email-help"}
              className="mt-2 min-h-12 w-full rounded-[3px] border border-[color:var(--surface-5)] bg-[color:var(--surface-4)] px-4 text-[15px] font-bold focus-visible:outline-none focus-visible:ring-2"
              style={{ borderColor: error ? "#dc1e32" : undefined, color: INK }}
              placeholder="email@example.com"
            />
            <p id="reset-email-help" className="mt-2 text-[12px] opacity-70">
              セキュリティのため、登録有無にかかわらず同じ完了画面を表示します。
            </p>
            {error && <p id="reset-email-error" className="mt-3 text-[12px] font-bold text-[color:var(--tone-danger-ink)]" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={!hydrated || loading}
              className="mt-5 min-h-12 w-full rounded-full px-6 text-[13px] font-black focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50"
              style={{ background: ACCENT, color: DARK }}
            >
              {loading ? "送信中..." : "再設定メールを送信"}
            </button>
          </form>
        )}

        <Link href="/login" className="mt-6 inline-flex min-h-11 items-center text-[12px] font-black" style={{ color: PINK }}>
          ← ログインへ戻る
        </Link>
      </main>
    </div>
  );
}
