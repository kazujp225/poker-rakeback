"use client";

import { BORDER } from "@/lib/theme";

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.858-3.048.858-2.344 0-4.328-1.583-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.704A5.41 5.41 0 0 1 3.682 9c0-.591.102-1.166.282-1.704V4.964H.957A8.997 8.997 0 0 0 0 9c0 1.452.348 2.827.957 4.036l3.007-2.332Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.964L3.964 7.296C4.672 5.168 6.656 3.58 9 3.58Z"
      />
    </svg>
  );
}

// Google ログイン/新規登録の共通ボタン（Supabase Auth 経由）。
// Supabase の authorize エンドポイントへ遷移し、Google認証後は
// /auth/oauth-complete にトークン付き(#access_token)で戻る。
// そこで NextAuth セッションへ変換し、新規=ハンドル設定 / 既存=ホームへ振り分ける。
export function GoogleButton({ label = "Google で続ける" }: { label?: string }) {
  function startGoogleLogin() {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) {
      // 設定不足時は何もしない（本番ではSupabase URLが必ず入る）
      return;
    }
    const redirectTo = `${window.location.origin}/auth/oauth-complete`;
    const url = `${base}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
    window.location.href = url;
  }

  return (
    <button
      type="button"
      onClick={startGoogleLogin}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-full border text-[13px] font-black transition-colors hover:bg-black/5"
      style={{ borderColor: BORDER, background: "#fff", color: "#1f1f1f" }}
    >
      <GoogleGlyph />
      <span>{label}</span>
    </button>
  );
}
