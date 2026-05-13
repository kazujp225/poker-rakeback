"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { toast } from "@/components/ui/toaster";
import { INK, PINK, YELLOW, CREAM, headingEn, BORDER , SOFT_PINK } from "@/lib/theme";

type Role = "player" | "admin" | "shop_staff";

const ROLE_OPTIONS: { value: Role; label: string; labelEn: string }[] = [
  { value: "player", label: "プレイヤー", labelEn: "PLAYER" },
  { value: "shop_staff", label: "店舗スタッフ", labelEn: "SHOP" },
  { value: "admin", label: "管理者", labelEn: "ADMIN" },
];

function StageLabel({ stage }: { stage: string }) {
  const map: Record<string, { text: string; bg: string; fg: string }> = {
    tier1: { text: "①仮登録", bg: "rgba(255,255,255,0.05)", fg: INK },
    tier2_applied: { text: "②承認待ち", bg: YELLOW, fg: INK },
    tier2_approved: { text: "②承認済", bg: PINK, fg: "#fff" },
    tier3: { text: "③稼働可", bg: "#00963c", fg: "#fff" },
  };
  const s = map[stage] ?? map.tier1;
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      style={{ background: s.bg, color: s.fg }}
    >
      {s.text}
    </span>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { state, signInAs } = useMockStore();
  const [role, setRole] = useState<Role>("player");

  function quickSignIn(id: string) {
    if (role === "player") {
      signInAs({ role: "player", playerId: id });
      toast("プレイヤーとしてログインしました", "success");
      router.push("/player/home");
    } else if (role === "admin") {
      signInAs({ role: "admin", adminId: id });
      toast("管理者としてログインしました", "success");
      router.push("/admin/dashboard");
    } else {
      const staff = state.shopStaffs.find((s) => s.id === id);
      if (!staff) return;
      signInAs({ role: "shop_staff", staffId: id, roomId: staff.roomId });
      toast("店舗スタッフとしてログインしました", "success");
      router.push("/shop/dashboard");
    }
  }

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: BORDER, background: "rgba(11,14,17,0.95)",  }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: YELLOW, color: INK }}>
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

        {/* Unified Login Form */}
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
                className="w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                placeholder="email@example.com"
                readOnly
              />
            </div>
            <div>
              <label className="text-[11px] font-bold block mb-1.5" style={{ opacity: 0.6 }}>
                パスワード
              </label>
              <input
                type="password"
                className="w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                placeholder="••••••••"
                readOnly
              />
            </div>
            <p className="text-[11px]" style={{ color: INK, opacity: 0.5 }}>
              ※デモ環境: 下のアカウント一覧からタップでログインできます
            </p>
          </div>
        </div>

        {/* Demo Quick Login (collapsed by role) */}
        <div className="mb-4">
          <div className="text-[10px] font-black tracking-[0.18em] mb-3" style={{ color: PINK }}>
            DEMO ACCOUNTS
          </div>
          <div className="flex gap-2 mb-4">
            {ROLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRole(opt.value)}
                className="flex-1 rounded-full border py-2 text-center transition-colors"
                style={{
                  borderColor: role === opt.value ? INK : "rgba(255,255,255,0.05)",
                  background: role === opt.value ? SOFT_PINK : "transparent",
                  color: role === opt.value ? "#fff" : INK,
                }}
              >
                <div className="text-[10px] font-black tracking-[0.14em]">{opt.labelEn}</div>
                <div className="mt-0.5 text-[11px] font-bold">{opt.label}</div>
              </button>
            ))}
          </div>
        </div>

        <div
          className="overflow-hidden rounded-[6px] border"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="px-3 py-3">
            {role === "player" && state.players.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => quickSignIn(p.id)}
                className="mt-2 w-full rounded-[4px] border p-3.5 text-left transition-colors first:mt-0"
                style={{ borderColor: "rgba(36,25,22,0.14)", background: "rgba(255,253,247,0.6)" }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-black">{p.screenName}</div>
                    <div className="mt-0.5 truncate text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                      {p.email}
                    </div>
                  </div>
                  <StageLabel stage={p.registrationStage} />
                </div>
              </button>
            ))}

            {role === "shop_staff" && state.shopStaffs.map((s) => {
              const room = state.rooms.find((r) => r.id === s.roomId);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => quickSignIn(s.id)}
                  className="mt-2 w-full rounded-[4px] border p-3.5 text-left transition-colors first:mt-0"
                  style={{ borderColor: "rgba(36,25,22,0.14)", background: "rgba(255,253,247,0.6)" }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-black">{s.name}</div>
                      <div className="mt-0.5 truncate text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                        {room?.name ?? "—"}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}

            {role === "admin" && state.admins.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => quickSignIn(a.id)}
                className="mt-2 w-full rounded-[4px] border p-3.5 text-left transition-colors first:mt-0"
                style={{ borderColor: "rgba(36,25,22,0.14)", background: "rgba(255,253,247,0.6)" }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-black">{a.name}</div>
                    <div className="mt-0.5 truncate text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                      {a.email}
                    </div>
                  </div>
                  <span
                    className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
                    style={{ background: PINK, color: "#FFF8F6" }}
                  >
                    ADMIN
                  </span>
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
