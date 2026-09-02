"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { getMyPlayerProfile } from "@/lib/actions/players";
import { INK } from "@/lib/theme";

// Google等のOAuth(Supabase Auth)サインイン直後の中継ページ。
// URLハッシュの access_token を NextAuth セッションへ変換し、
// ハンドルネーム未設定の新規ユーザー → ハンドル設定へ、
// 既存ユーザー → プレイヤーホームへ振り分ける。
export default function OAuthCompletePage() {
  const router = useRouter();
  const [message, setMessage] = useState("ログイン処理中...");

  useEffect(() => {
    let cancelled = false;

    async function routeByProfile(attempt = 0): Promise<void> {
      try {
        const profile = await getMyPlayerProfile();
        if (cancelled) return;
        if (!profile) {
          if (attempt < 3) {
            setTimeout(() => void routeByProfile(attempt + 1), 500);
            return;
          }
          router.replace("/login");
          return;
        }
        if (!profile.screenName || profile.screenName.trim() === "") {
          router.replace("/onboarding/handle");
        } else {
          router.replace("/player/home");
        }
      } catch {
        if (cancelled) return;
        if (attempt < 3) {
          setTimeout(() => void routeByProfile(attempt + 1), 500);
          return;
        }
        router.replace("/player/home");
      }
    }

    async function run() {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const token = hash.get("access_token") ?? "";
      const authError = hash.get("error_description") ?? hash.get("error");
      // トークンをURLから消す（履歴に残さない）
      window.history.replaceState({}, "", window.location.pathname);

      if (authError) {
        if (!cancelled) {
          setMessage("Google認証に失敗しました。ログイン画面に戻ります...");
          setTimeout(() => router.replace("/login?error=oauth"), 1200);
        }
        return;
      }

      if (token) {
        // Supabaseの検証済みトークンでNextAuthセッションを発行（新規は自動でプレイヤー作成）
        try {
          await signIn("credentials", { token, redirect: false });
        } catch {
          // セッション発行に失敗しても、既存セッションがあれば下で拾う
        }
      }

      await routeByProfile();
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div
      className="flex min-h-[100dvh] items-center justify-center"
      style={{ background: "var(--canvas)", color: INK }}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[color:rgba(var(--overlay-rgb),0.2)] border-t-yellow-400" />
        <p className="text-[13px] font-bold opacity-70">{message}</p>
      </div>
    </div>
  );
}
