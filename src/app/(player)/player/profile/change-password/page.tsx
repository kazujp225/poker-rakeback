"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { requestPlayerPasswordReset } from "@/lib/actions/auth";
import { BORDER, INK, PINK, headingEn, inputCls, DARK, ACCENT } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { useI18n } from "@/lib/i18n";

export default function PlayerChangePasswordPage() {
  const { data: sessionData, status } = useSession();
  const { locale } = useI18n();
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");

  const email = sessionData?.user?.email ?? "";

  async function handleSendVerification(e: React.FormEvent) {
    e.preventDefault();
    if (!email) {
      toast("メールアドレスが確認できません", "danger");
      return;
    }
    setLoading(true);
    const formData = new FormData();
    formData.set("email", email);
    const result = await requestPlayerPasswordReset(formData);
    setLoading(false);

    if (!result.success) {
      toast(result.error, "danger");
      return;
    }
    setSentEmail(email);
    setSent(true);
    toast("パスワード変更用の認証メールを送信しました", "success");
  }

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${ACCENT} transparent transparent transparent` }} />
      </div>
    );
  }

  if (status !== "authenticated") {
    return (
      <div className="min-h-screen px-4 py-16 text-center" style={{ background: "var(--canvas)", color: INK }}>
        <p className="text-[14px]">ログインが必要です。</p>
        <Link href="/login" className="mt-4 inline-block font-bold" style={{ color: PINK }}>
          ログイン画面へ
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-2xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mb-6">
        <Link href="/player/profile" className="inline-flex min-h-6 items-center text-[12px] font-bold text-[color:var(--ink-3)] transition-colors hover:text-[color:var(--ink-1)]">
          ← マイページに戻る
        </Link>
        <p className="mt-4 text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          SECURITY & PASSWORD
        </p>
        <h1 className="mt-1 text-[28px] font-black" style={headingEn}>
          パスワード変更 (メール認証)
        </h1>
        <p className="mt-2 text-[13px] leading-6 opacity-70">
          セキュリティ確保のため、ご登録中のメールアドレス宛に本人確認用の認証メールを送信します。
        </p>
      </div>

      <div className="rounded-[6px] border p-6" style={{ borderColor: BORDER, background: "transparent" }}>
        {sent ? (
          <div className="space-y-4">
            <div className="rounded border p-4" style={{ borderColor: `${BORDER}88`, background: "rgba(158,240,183,0.05)" }}>
              <p className="text-[10px] font-black tracking-[0.18em] text-[color:var(--tone-success-ink)]">
                VERIFICATION EMAIL SENT
              </p>
              <h2 className="mt-1 text-[16px] font-black text-[color:var(--ink-1)]">認証メールを送信しました</h2>
              <p className="mt-2 text-[13px] font-bold text-[color:var(--info-ink)] break-all">{sentEmail}</p>
              <p className="mt-3 text-[12px] leading-5 opacity-70">
                メール内の【認証リンク】をタップして、新しいパスワードを設定してください。
              </p>
            </div>

            <div className="pt-2 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setSent(false)}
                className="min-h-11 rounded-full border px-5 text-[12px] font-bold opacity-80 hover:opacity-100"
                style={{ borderColor: BORDER }}
              >
                メールを再送信する
              </button>
              <Link
                href="/player/profile"
                className="min-h-11 flex items-center justify-center rounded-full border px-5 text-[12px] font-bold"
                style={{ borderColor: BORDER, color: INK }}
              >
                マイページへ戻る
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSendVerification} className="space-y-5">
            <div>
              <label htmlFor="change-password-email" className="block text-[11px] font-black tracking-[0.1em] mb-1.5" style={{ color: PINK }}>
                対象アカウントのメールアドレス
              </label>
              <input
                id="change-password-email"
                type="email"
                value={email}
                disabled
                className={inputCls + " opacity-70 cursor-not-allowed"}
              />
              <p className="text-ellipsis mt-1.5 text-[11px] opacity-70">
                ※このアドレス宛にパスワード変更用のワンタイム認証メールが届きます。
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              data-allow-wrap="true"
              className="w-full min-h-12 rounded-full px-4 py-2 text-center font-black text-[13px] leading-5 transition-all disabled:opacity-50"
              style={{ background: ACCENT, color: DARK }}
            >
              {loading ? "送信中..." : "認証メールを送信してパスワードを変更"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
