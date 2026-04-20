"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { Card } from "@/components/ui/card";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { Button } from "@/components/ui/button";
import {
  formatJst,
  getActiveSessionOfPlayer,
  getApprovedRoomsForPlayer,
  getPendingPointsOfPlayer,
  getPlayerBalance,
  getRoomById,
} from "@/lib/mock-store/selectors";

export default function PlayerHomePage() {
  const { state } = useMockStore();
  const { auth } = state;

  if (auth.role !== "player") {
    return (
      <PageContainer>
        <Card>
          <p>プレイヤーとしてログインしてください。</p>
          <Link href="/login" className="text-[#2864f0] underline">ログインへ</Link>
        </Card>
      </PageContainer>
    );
  }

  const playerId = auth.playerId;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;

  const active = getActiveSessionOfPlayer(state, playerId);
  const approvedRooms = getApprovedRoomsForPlayer(state, playerId);
  const pending = state.promoApplications.find(
    (a) => a.playerId === playerId && a.adminStatus === "pending"
  );
  const anyApproved = approvedRooms.length > 0;
  const balance = getPlayerBalance(state, playerId);
  const pendingPts = getPendingPointsOfPlayer(state, playerId);

  // 次の行動カード
  let nextTitle = "";
  let nextBody = "";
  let nextCta: { href: string; label: string } | null = null;
  if (active) {
    const room = getRoomById(state, active.roomId);
    nextTitle = "稼働中";
    nextBody = `${room?.name ?? "-"} / ${active.currentRateLabel ?? "-"}`;
    nextCta = { href: "/player/session/active", label: "稼働画面へ" };
  } else if (player.registrationStage === "tier1") {
    nextTitle = "プロモ申込で稼働準備をしよう";
    nextBody = "パスポート・フライトチケットを登録して対象店舗の認証を受けます。";
    nextCta = { href: "/player/profile", label: "プロモを申し込む" };
  } else if (pending) {
    nextTitle = "管理者が書類を確認中";
    nextBody = "通常1〜2営業日ほどで承認されます。";
  } else if (!anyApproved) {
    nextTitle = "対象店舗の認証待ち";
    nextBody = "地域内の各店舗の認証を待っています。1店舗以上承認されるとプレイヤーズカード登録が可能になります。";
    nextCta = { href: "/player/profile", label: "認証状況を見る" };
  } else if (player.registrationStage !== "tier3") {
    nextTitle = "現地でプレイヤーズカード番号を登録しよう";
    nextBody = "承認された店舗ごとにカード番号を登録できます。";
    nextCta = { href: "/player/profile", label: "カード番号を登録" };
  } else {
    nextTitle = "稼働開始できます";
    nextBody = "承認済みの店舗を選んでセッションを開始してください。";
    nextCta = { href: "/player/session/start", label: "稼働を開始する" };
  }

  return (
    <PageContainer>
      <PageHeader title={`こんにちは、${player.screenName}さん`} description="現在の状況と次の行動" />

      <Card className="mb-6 bg-[#e3ecfd] !border-[#2864f0]/40">
        <div className="flex items-center gap-2 mb-2">
          <StatusTag tone="info">次の行動</StatusTag>
        </div>
        <h2 className="text-[18px] font-bold text-[#1e46aa] mb-1">{nextTitle}</h2>
        <p className="text-[14px] text-[#323232] mb-3">{nextBody}</p>
        {nextCta && (
          <Link href={nextCta.href}>
            <Button>{nextCta.label}</Button>
          </Link>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <p className="text-[12px] text-[#8c8989] mb-1">ポイント残高</p>
          <p className="text-[28px] font-bold tabular-nums text-[#323232]">{balance.toLocaleString()}pt</p>
          {pendingPts > 0 && (
            <p className="text-[12px] text-[#a86600] mt-1">承認待ち +{pendingPts.toLocaleString()}pt</p>
          )}
        </Card>
        <Card>
          <p className="text-[12px] text-[#8c8989] mb-1">認証済の店舗</p>
          <p className="text-[28px] font-bold tabular-nums text-[#323232]">{approvedRooms.length}<span className="text-[14px] font-normal">店舗</span></p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#8c8989] mb-1">最終稼働</p>
          <p className="text-[18px] font-bold text-[#323232]">{formatJst(player.lastActiveAt)}</p>
        </Card>
      </div>

      <SectionHeader title="注目のプロモーション" />
      <div className="grid gap-3 mb-8">
        {state.promotions
          .filter((p) => p.kind === "promo" && p.status === "active")
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .slice(0, 3)
          .map((p) => (
            <Link key={p.id} href={`/promotions/${p.id}`}>
              <Card className="!p-0 overflow-hidden hover:shadow-md transition-shadow">
                <div
                  className="h-20 flex items-center justify-center text-white font-bold uppercase tracking-wider text-[13px]"
                  style={{ background: "linear-gradient(135deg,#2864f0,#1e46aa)" }}
                >
                  PROMOTION
                </div>
                <div className="p-3">
                  <h3 className="text-[15px] font-bold text-[#323232] leading-tight">{p.title}</h3>
                  <p className="text-[12px] text-[#595959] mt-1 line-clamp-2">{p.summary ?? p.body}</p>
                  <p className="text-[11px] text-[#2864f0] font-bold mt-2 text-right">詳細を見る →</p>
                </div>
              </Card>
            </Link>
          ))}
      </div>
    </PageContainer>
  );
}
