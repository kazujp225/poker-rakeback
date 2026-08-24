"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useMockStore } from "@/lib/mock-store/provider";
import { GoogleButton } from "@/components/auth/google-button";
import { toast } from "@/components/ui/toaster";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_SECONDARY } from "@/lib/theme";
import type { Role } from "@/lib/types/role";
import { useI18n } from "@/lib/i18n";
import { LanguageMenu } from "@/components/language-menu";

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

// デモアカウントの email → 認証ユーザーID（auth.ts の LOCAL_DEMO_USERS と一致させる）。
// これにより、押したボタンごとにそのアカウント本人の player home / データが表示される。
const DEMO_PLAYER_ID_BY_EMAIL: Record<string, string> = {
  "taro@example.com": "p-taro",
  "hanako@example.com": "p-hanako",
  "kenta@example.com": "p-kenta",
  "newbie@example.com": "p-newbie",
};

const DEMO_STAFF_BY_EMAIL: Record<string, { staffId: string; roomId: string }> = {
  "staff@metrocard.ph": { staffId: "staff-metro", roomId: "room-metro" },
  "staff@solaire.ph": { staffId: "staff-solaire", roomId: "room-solaire" },
  "staff@rwm.ph": { staffId: "staff-rwm", roomId: "room-rwm" },
};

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
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { locale, t } = useI18n();

  async function handleLogin(loginEmail: string, loginPassword: string) {
    setLoading(true);
    setError("");

    let targetRole: Role = role;
    const emailLower = (loginEmail || "").toLowerCase();
    if (emailLower.includes("staff") || emailLower.includes("shop")) {
      targetRole = "shop_staff";
    } else if (emailLower.includes("admin")) {
      targetRole = "admin";
    } else {
      targetRole = "player";
    }

    // モックストアの認証状態を「押したアカウント本人」に更新する。
    // playerId 等は auth.ts / seed.ts と一致するIDを使い、各アカウント固有の
    // player home / データが表示されるようにする（従来は p-1 固定で全員同じ表示だった）。
    if (targetRole === "player") {
      signInAs({
        role: "player",
        playerId: DEMO_PLAYER_ID_BY_EMAIL[emailLower] ?? "p-taro",
      });
    } else if (targetRole === "shop_staff") {
      const staff = DEMO_STAFF_BY_EMAIL[emailLower] ?? { staffId: "staff-metro", roomId: "room-metro" };
      signInAs({ role: "shop_staff", staffId: staff.staffId, roomId: staff.roomId });
    } else {
      signInAs({ role: "admin", adminId: "admin-ichiro" });
    }

    const redirectTo = callbackUrl || ROLE_REDIRECT[targetRole];
    toast(locale === "en" ? "Logged in successfully" : "ログインしました", "success");

    // NextAuthセッション（Cookie）を確立してから遷移する。
    // 待たずに遷移すると Cookie が間に合わず、遷移先でログイン本人が反映されない。
    // Safari等でsignInがハングしても最大2.5秒で必ず遷移するようタイムアウトを併用。
    await Promise.race([
      signIn("credentials", {
        email: loginEmail,
        password: loginPassword,
        redirect: false,
      }).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);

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
          <div className="flex items-center gap-2">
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

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-8">
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            LOG IN.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            {t("login_desc")}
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
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "login-error" : undefined}
                  className="min-h-12 w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none focus-visible:ring-2"
                  style={{ borderColor: BORDER, background: "transparent", color: INK }}
                  placeholder="••••••••"
                />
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
                style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
              >
                {loading ? (locale === "en" ? "LOGGING IN..." : "ログイン中...") : t("login").toUpperCase()}
              </button>
            </div>
          </div>
        </form>

        {/* Google で続ける（ログイン / 新規登録 共通） */}
        <div className="mb-6">
          <div className="mb-3 flex items-center gap-3" aria-hidden="true">
            <div className="h-px flex-1" style={{ background: "rgba(255,255,255,0.1)" }} />
            <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: INK, opacity: 0.4 }}>
              OR
            </span>
            <div className="h-px flex-1" style={{ background: "rgba(255,255,255,0.1)" }} />
          </div>
          <GoogleButton />
        </div>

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
                  borderColor: role === opt.value ? "#FACC15" : "rgba(255,255,255,0.12)",
                  background: role === opt.value ? "rgba(250,204,21,0.15)" : "transparent",
                  color: role === opt.value ? "#FACC15" : INK,
                }}
              >
                <div className="text-[10px] font-black tracking-[0.14em]">{opt.labelEn}</div>
                <div className="mt-0.5 text-[11px] font-bold">{getRoleLabel(opt)}</div>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {DEMO_ACCOUNTS[role].map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => quickSignIn(account.email)}
                className="w-full rounded-[8px] border p-3.5 text-left transition-all cursor-pointer hover:border-[#FACC15]/60 hover:bg-white/[0.06] active:scale-98"
                style={{ borderColor: "rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.03)" }}
              >
                <div className="truncate text-[13px] font-black text-white">{account.name}</div>
                <div className="mt-0.5 truncate text-[11px] text-gray-400">
                  {account.email}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Sign up CTA */}
        <div
          className="mt-4 rounded-[6px] border p-5 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            NEW HERE?
          </div>
          <p className="mt-2 text-[14px] font-bold">{t("new_here_desc")}</p>
          <Link
            href="/signup"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: PINK, color: "#FFF8F6", borderColor: BORDER }}
          >
            {locale === "en" ? "SIGN UP" : "新規登録"}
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
