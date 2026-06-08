"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, Suspense } from "react";
import { signIn } from "next-auth/react";
import { toast } from "@/components/ui/toaster";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import type { Role } from "@/lib/types/role";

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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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
        setError("メールアドレスまたはパスワードが正しくありません");
        setLoading(false);
        return;
      }

      // セッションからDBが判定した実際のロールを取得してリダイレクト
      let redirectTo = "/login";
      try {
        let session = null;
        // セッションがブラウザCookieに反映されるのを待つためリトライを入れる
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
          // プレイヤーかつcallbackUrlがある場合はそちらへ
          if (sessionRole === "player" && callbackUrl) {
            redirectTo = callbackUrl;
          } else {
            redirectTo = ROLE_REDIRECT[sessionRole];
          }
        } else {
          // タイミング問題でセッションが取れなかった場合のフォールバック推測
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
        redirectTo = "/player/home"; // フォールバック
      }

      toast("ログインしました", "success");
      router.push(redirectTo);
      router.refresh();
    } catch {
      setError("ログインに失敗しました");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    handleLogin(email, password);
  }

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
          <Link
            href="/signup"
            className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
            style={{ borderColor: BORDER, color: INK }}
          >
            SIGN UP
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-8">
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            LOG IN.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            メールアドレスとパスワードでログイン。ロールはサーバー側で自動判別されます。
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
                  メールアドレス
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
                  パスワード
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
                {loading ? "LOGGING IN..." : "LOG IN"}
              </button>
            </div>
          </div>
        </form>

        {/* Sign up CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            NEW HERE?
          </div>
          <p className="mt-2 text-[14px] font-bold">はじめての方は新規登録へ</p>
          <Link
            href="/signup"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
          >
            SIGN UP / 新規登録
          </Link>
        </div>

        {/* Footer link */}
        <div className="mt-8 text-center">
          <Link
            href="/"
            className="text-[12px] font-bold"
            style={{ color: PINK }}
          >
            ← トップページへ戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
