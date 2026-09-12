"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { completePlayerSignup, resetPlayerPasswordWithEmail } from "@/lib/actions/auth";
import { BORDER, INK, PINK, SURFACE_MUTED, headingEn, DARK, ACCENT } from "@/lib/theme";

type VerifyState = "verifying" | "signup_done" | "reset_ready" | "reset_done" | "error";

export default function EmailVerifiedPage() {
  return (
    <Suspense fallback={<VerificationShell><p>認証情報を確認しています...</p></VerificationShell>}>
      <EmailVerifiedContent />
    </Suspense>
  );
}

function EmailVerifiedContent() {
  const searchParams = useSearchParams();
  const purpose = searchParams.get("purpose");
  const attemptId = searchParams.get("attempt") ?? "";
  const [state, setState] = useState<VerifyState>("verifying");
  const [accessToken, setAccessToken] = useState("");
  const [error, setError] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const token = hash.get("access_token") ?? "";
      const authError = hash.get("error_description");
      window.history.replaceState({}, "", `${window.location.pathname}${window.location.search}`);

      if (authError || !token || !attemptId || !["signup", "password_reset"].includes(purpose ?? "")) {
        if (!cancelled) {
          setError(authError ?? "認証リンクが正しくないか、有効期限が切れています");
          setState("error");
        }
        return;
      }

      if (purpose === "password_reset") {
        if (!cancelled) {
          setAccessToken(token);
          setState("reset_ready");
        }
        return;
      }

      const result = await completePlayerSignup({ accessToken: token, attemptId });
      if (cancelled) return;
      if (result.success) {
        setState("signup_done");
        // メール認証完了と同時に、登録成功時の短時間チケットでサインインし
        // そのままログイン状態でオンボーディングへ遷移する。
        try {
          if (result.loginTicket) await signIn("credentials", { loginTicket: result.loginTicket, redirect: false });
        } catch {
          // セッション発行に失敗しても登録自体は完了している。ログイン画面へ誘導。
        }
        if (!cancelled) window.location.href = "/onboarding";
      } else {
        setError(result.error);
        setState("error");
      }
    };
    void verify();
    return () => { cancelled = true; };
  }, [attemptId, purpose]);

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const result = await resetPlayerPasswordWithEmail({
      accessToken,
      attemptId,
      newPassword,
      newPasswordConfirmation: confirmation,
    });
    setSaving(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    setAccessToken("");
    setNewPassword("");
    setConfirmation("");
    setState("reset_done");
    // 再設定完了と同時に、再設定成功時の短時間チケットでログインして遷移する。
    try {
      if (result.loginTicket) await signIn("credentials", { loginTicket: result.loginTicket, redirect: false });
    } catch {
      // セッション発行に失敗しても再設定は完了している。ログイン画面へ誘導。
    }
    window.location.href = "/player/home";
  }

  return (
    <VerificationShell>
      <div aria-live="polite">
        {state === "verifying" && (
          <div className="py-8 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[color:rgba(var(--overlay-rgb),0.2)] border-t-white" />
            <p className="mt-4 text-[14px] font-bold">認証情報を確認しています...</p>
          </div>
        )}

        {state === "signup_done" && (
          <SuccessResult title="メール認証が完了しました" description="登録時に設定したメールアドレスとパスワードでログインできます。" />
        )}

        {state === "reset_done" && (
          <SuccessResult title="パスワードを再設定しました" description="新しいパスワードでログインしてください。" />
        )}

        {state === "reset_ready" && (
          <form onSubmit={resetPassword} noValidate>
            {/* 英字キッカーは翻訳ブリッジの置換対象から外す。訳すと直下の H1 と同文になるため（/login と同じ扱い）。 */}
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }} data-no-translate>NEW PASSWORD</p>
            <h1 className="mt-2 text-[26px] font-black">新しいパスワードを設定</h1>
            <p className="mt-2 text-[13px] leading-6 opacity-65">6文字以上で入力してください。</p>
            <PasswordField id="new-password" label="新しいパスワード" value={newPassword} onChange={setNewPassword} />
            <PasswordField id="new-password-confirmation" label="新しいパスワード（確認）" value={confirmation} onChange={setConfirmation} />
            {error && <p className="mt-3 text-[12px] font-bold text-[color:var(--tone-danger-ink)]" role="alert">{error}</p>}
            <button type="submit" disabled={saving} className="mt-5 min-h-12 w-full rounded-full px-6 text-[13px] font-black focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50" style={{ background: ACCENT, color: DARK }}>
              {saving ? "変更中..." : "パスワードを変更"}
            </button>
          </form>
        )}

        {state === "error" && (
          <div role="alert">
            <p className="text-[10px] font-black tracking-[0.18em] text-[color:var(--tone-danger-ink)]" data-no-translate>VERIFICATION FAILED</p>
            <h1 className="mt-2 text-[24px] font-black">認証を完了できませんでした</h1>
            <p className="mt-3 text-[13px] leading-6 opacity-70">{error}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <Link href="/signup" className="inline-flex min-h-12 items-center justify-center rounded-full border px-5 text-[12px] font-black" style={{ borderColor: BORDER }}>新規登録へ</Link>
              <Link href="/forgot-password" className="inline-flex min-h-12 items-center justify-center rounded-full px-5 text-[12px] font-black" style={{ background: ACCENT, color: DARK }}>パスワードを再設定</Link>
            </div>
          </div>
        )}
      </div>
    </VerificationShell>
  );
}

function VerificationShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-[color:var(--canvas)]" style={{ color: INK }}>
      <header className="border-b" style={{ borderColor: BORDER }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-full border text-[10px] font-bold" style={{ borderColor: BORDER, background: SURFACE_MUTED }}>PB</span>
            <span style={{ ...headingEn, fontSize: 18 }}>verify.</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeMenu />
            <LanguageMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[560px] px-4 pb-16 pt-8">
        <section className="rounded-[6px] border p-5 sm:p-6" style={{ borderColor: BORDER }}>
          {children}
        </section>
      </main>
    </div>
  );
}

function PasswordField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="mt-5">
      <label htmlFor={id} className="block text-[11px] font-black" style={{ color: PINK }}>{label}</label>
      <input id={id} type="password" value={value} onChange={(event) => onChange(event.target.value)} autoComplete="new-password" minLength={6} required className="mt-2 min-h-12 w-full rounded-[3px] border border-[color:var(--surface-5)] bg-[color:var(--surface-4)] px-4 text-[15px] font-bold focus-visible:outline-none focus-visible:ring-2" style={{ color: INK }} />
    </div>
  );
}

function SuccessResult({ title, description }: { title: string; description: string }) {
  return (
    <div className="text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full text-[26px] font-black" style={{ background: `color-mix(in srgb, var(--accent) 13%, transparent)`, color: PINK }}>✓</div>
      <h1 className="mt-4 text-[24px] font-black">{title}</h1>
      <p className="mt-3 text-[13px] leading-6 opacity-70">{description}</p>
      <Link href="/login" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full px-6 text-[13px] font-black" style={{ background: ACCENT, color: DARK }}>ログインへ</Link>
    </div>
  );
}
