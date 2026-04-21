"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { toast } from "@/components/ui/toaster";

const INK = "#241916";
const PINK = "#e4007f";
const YELLOW = "#faee00";
const CREAM = "#fff8df";

const headingEn = {
  fontFamily: '"Libre Franklin", sans-serif',
  fontStyle: "italic" as const,
  fontWeight: 900 as const,
  letterSpacing: "-0.03em",
  lineHeight: 0.92,
} as const;

type Role = "player" | "admin" | "shop_staff";

const ROLE_OPTIONS: { value: Role; label: string; labelEn: string }[] = [
  { value: "player", label: "プレイヤー", labelEn: "PLAYER" },
  { value: "shop_staff", label: "店舗スタッフ", labelEn: "SHOP" },
  { value: "admin", label: "管理者", labelEn: "ADMIN" },
];

function StageLabel({ stage }: { stage: string }) {
  const map: Record<string, { text: string; bg: string; fg: string }> = {
    tier1: { text: "①仮登録", bg: "rgba(36,25,22,0.08)", fg: INK },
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
    <div className="min-h-screen" style={{ background: "#fffdf7", color: INK }}>
      {/* Header */}
      <header className="border-b" style={{ borderColor: INK, background: "rgba(255,253,247,0.92)", backdropFilter: "blur(14px)" }}>
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="relative block h-8 w-8 rounded-full border" style={{ borderColor: INK, background: YELLOW }}>
              <span className="ants-bob absolute inset-0 block">
                <Image src="/monkey/monkey-01.png" alt="" fill className="object-contain p-0.5" />
              </span>
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.18em]" style={{ color: PINK }}>POKER BANANA</div>
              <div style={{ ...headingEn, color: INK, fontSize: 18 }}>login.</div>
            </div>
          </Link>
          <Link
            href="/signup"
            className="rounded-full border px-4 py-1.5 text-[11px] font-black tracking-[0.1em]"
            style={{ borderColor: INK, color: INK }}
          >
            SIGN UP
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-[560px] px-4 pt-8 pb-16">
        {/* Hero */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#fff" }}
          >
            MOCK LOGIN
          </span>
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(36px, 12vw, 56px)" }}>
            LOG IN.
          </h1>
          <p className="mt-3 text-[13px] leading-7" style={{ color: INK, opacity: 0.72 }}>
            バックエンド無しのデモ環境です。下のアカウントをタップするだけでログインできます。
          </p>
        </div>

        {/* Role Tabs */}
        <div className="flex gap-2 mb-5">
          {ROLE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setRole(opt.value)}
              className="flex-1 rounded-full border py-2.5 text-center transition-colors"
              style={{
                borderColor: role === opt.value ? INK : "rgba(36,25,22,0.18)",
                background: role === opt.value ? INK : "transparent",
                color: role === opt.value ? "#fff" : INK,
              }}
            >
              <div className="text-[10px] font-black tracking-[0.14em]">{opt.labelEn}</div>
              <div className="mt-0.5 text-[12px] font-bold">{opt.label}</div>
            </button>
          ))}
        </div>

        {/* Account List */}
        <div
          className="overflow-hidden rounded-[24px] border"
          style={{ borderColor: INK, background: "#fff" }}
        >
          <div className="px-4 pt-4 pb-2">
            <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
              SELECT ACCOUNT
            </div>
            <div className="mt-1 text-[13px] font-bold" style={{ opacity: 0.6 }}>
              タップしてログイン
            </div>
          </div>

          <div className="px-3 pb-3">
            {role === "player" && state.players.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => quickSignIn(p.id)}
                className="mt-2 w-full rounded-[16px] border p-3.5 text-left transition-colors first:mt-0"
                style={{ borderColor: "rgba(36,25,22,0.14)", background: "rgba(255,253,247,0.6)" }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-black">{p.screenName}</div>
                    <div className="mt-0.5 truncate text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                      {p.email} / {p.realNameAlpha}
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
                  className="mt-2 w-full rounded-[16px] border p-3.5 text-left transition-colors first:mt-0"
                  style={{ borderColor: "rgba(36,25,22,0.14)", background: "rgba(255,253,247,0.6)" }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-black">{s.name}</div>
                      <div className="mt-0.5 truncate text-[11px]" style={{ color: INK, opacity: 0.5 }}>
                        {s.email} / {room?.name ?? "—"}
                      </div>
                    </div>
                    {s.mustChangePassword && (
                      <span
                        className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
                        style={{ background: YELLOW, color: INK }}
                      >
                        初回PW変更
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            {role === "admin" && state.admins.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => quickSignIn(a.id)}
                className="mt-2 w-full rounded-[16px] border p-3.5 text-left transition-colors first:mt-0"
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
                    style={{ background: PINK, color: "#fff" }}
                  >
                    ADMIN
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Monkey decoration */}
        <div className="mt-6 flex items-center justify-center gap-3">
          <span className="ants-bob relative block h-[48px] w-[48px]">
            <Image src="/monkey/monkey-03.png" alt="" fill className="object-contain" />
          </span>
          <span className="text-[12px] font-bold" style={{ opacity: 0.4 }}>or</span>
          <span className="ants-bob relative block h-[48px] w-[48px]" style={{ animationDelay: "0.4s" }}>
            <Image src="/monkey/monkey-05.png" alt="" fill className="object-contain" />
          </span>
        </div>

        {/* Sign up CTA */}
        <div
          className="mt-4 rounded-[24px] border p-5 text-center"
          style={{ borderColor: INK, background: CREAM }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            NEW HERE?
          </div>
          <p className="mt-2 text-[14px] font-bold">はじめての方は新規登録へ</p>
          <Link
            href="/signup"
            className="mt-4 inline-flex h-12 items-center justify-center rounded-full border px-8 text-[13px] font-black tracking-[0.1em] transition-colors"
            style={{ background: PINK, color: "#fff", borderColor: INK }}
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
            ← ト���プページへ戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
