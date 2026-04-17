"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageContainer } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { useMockStore } from "@/lib/mock-store/provider";
import { toast } from "@/components/ui/toaster";

type Role = "player" | "admin" | "shop_staff";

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
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-[#e7e7e7]">
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 h-14 flex items-center justify-between">
          <Link href="/" className="font-bold text-[18px] text-[#323232]">
            Poker Rakeback
          </Link>
        </div>
      </header>
      <PageContainer className="flex-1">
        <div className="max-w-[560px] mx-auto">
          <h1 className="text-[28px] font-bold mb-2">ログイン（モック）</h1>
          <p className="text-[14px] text-[#595959] mb-6">
            バックエンド無しのデモ環境です。パスワード不要で、下のシード済みアカウントから選択してログインできます。
          </p>

          <Card className="mb-5">
            <div className="flex gap-2 mb-4">
              <Button
                variant={role === "player" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setRole("player")}
              >
                プレイヤー
              </Button>
              <Button
                variant={role === "shop_staff" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setRole("shop_staff")}
              >
                店舗スタッフ
              </Button>
              <Button
                variant={role === "admin" ? "primary" : "secondary"}
                size="sm"
                onClick={() => setRole("admin")}
              >
                管理者
              </Button>
            </div>

            {role === "player" && (
              <div className="space-y-2">
                {state.players.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => quickSignIn(p.id)}
                    className="w-full text-left border border-[#e7e7e7] rounded-[8px] p-3 hover:bg-[#f0f4fa] transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[15px]">{p.screenName}</div>
                        <div className="text-[12px] text-[#8c8989]">{p.email} ／ {p.realNameAlpha}</div>
                      </div>
                      <StageTag stage={p.registrationStage} />
                    </div>
                  </button>
                ))}
              </div>
            )}

            {role === "shop_staff" && (
              <div className="space-y-2">
                {state.shopStaffs.map((s) => {
                  const room = state.rooms.find((r) => r.id === s.roomId);
                  return (
                    <button
                      key={s.id}
                      onClick={() => quickSignIn(s.id)}
                      className="w-full text-left border border-[#e7e7e7] rounded-[8px] p-3 hover:bg-[#f0f4fa] transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-bold text-[15px]">{s.name}</div>
                          <div className="text-[12px] text-[#8c8989]">{s.email} ／ {room?.name}</div>
                        </div>
                        {s.mustChangePassword && <StatusTag tone="warning">初回PW変更</StatusTag>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {role === "admin" && (
              <div className="space-y-2">
                {state.admins.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => quickSignIn(a.id)}
                    className="w-full text-left border border-[#e7e7e7] rounded-[8px] p-3 hover:bg-[#f0f4fa] transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold text-[15px]">{a.name}</div>
                        <div className="text-[12px] text-[#8c8989]">{a.email}</div>
                      </div>
                      <StatusTag tone="info">管理者</StatusTag>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>新しいプレイヤーを作成</CardTitle>
              <CardDescription>①仮登録フォームからアカウントを作成</CardDescription>
            </CardHeader>
            <Link href="/signup">
              <Button variant="secondary" fullWidth>新規登録へ</Button>
            </Link>
          </Card>
        </div>
      </PageContainer>
    </div>
  );
}

function StageTag({ stage }: { stage: "tier1" | "tier2_applied" | "tier2_approved" | "tier3" }) {
  if (stage === "tier1") return <StatusTag tone="neutral">①仮登録</StatusTag>;
  if (stage === "tier2_applied") return <StatusTag tone="warning">②承認待ち</StatusTag>;
  if (stage === "tier2_approved") return <StatusTag tone="info">②承認済</StatusTag>;
  return <StatusTag tone="success">③稼働可</StatusTag>;
}
