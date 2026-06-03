"use client";

import Link from "next/link";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { MockResetButton } from "@/components/mock-reset-button";
import {
  getApprovedRoomsForPlayer,
  getShopApprovalsForApplication,
} from "@/lib/mock-store/selectors";
import { KycCard } from "./_components/kyc-card";
import { Tier2Card } from "./_components/tier2-card";
import { PlayerCardsCard } from "./_components/player-cards-card";
import { registerPlayerCard } from "@/lib/actions/player-cards";

export default function ProfilePage() {
  const { state, setState } = useMockStore();
  const { auth } = state;

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p>プレイヤーとしてログインしてください。</p>
        </div>
      </div>
    );
  }

  const playerId = auth.playerId;
  const player = state.players.find((p) => p.id === playerId)!;
  const kycVerification = state.kycVerifications.find(
    (v) => v.playerId === playerId
  );

  const application = state.promoApplications.find(
    (a) => a.playerId === playerId && (a.adminStatus === "pending" || a.adminStatus === "approved")
  );
  const shopApprovals = application ? getShopApprovalsForApplication(state, application.id) : [];
  const approvedRooms = getApprovedRoomsForPlayer(state, playerId);

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>My Page</h1>
        <p className="text-[13px] mt-2 opacity-60">3段階登録の進捗と各種設定</p>
      </div>

      {/* Step progress */}
      <div
        className="rounded-[6px] border px-6 py-5 mb-6"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <p className="text-[10px] font-black tracking-[0.18em] mb-3" style={{ color: PINK }}>REGISTRATION STATUS</p>
        <div className="flex items-center gap-2 flex-wrap">
          <StepBadge label="1. 仮登録" active done />
          <span className="text-[12px] opacity-30">&rarr;</span>
          <StepBadge
            label="2. プロモ申込"
            active={player.registrationStage !== "tier1"}
            done={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
          />
          <span className="text-[12px] opacity-30">&rarr;</span>
          <StepBadge
            label="3. プレイヤーズカード"
            active={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
            done={player.registrationStage === "tier3"}
          />
        </div>
      </div>

      {/* Stage 1: Basic info */}
      <div
        className="rounded-[6px] border px-6 py-6 mb-6"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <div className="flex items-center justify-between mb-1">
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 1</p>
          <span
            className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
            style={{ background: "#e6f9ec", color: "#00772f" }}
          >
            完了
          </span>
        </div>
        <h3 className="text-[18px] font-bold mb-1">仮登録情報</h3>
        <p className="text-[13px] opacity-50 mb-4">登録時に入力した基本情報</p>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>本名（アルファベット）</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.realNameAlpha} disabled />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>生年月日</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.dateOfBirth} disabled />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>スクリーンネーム</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.screenName} disabled />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>メール</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.email} disabled />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>電話番号（任意）</label>
            <input className={inputCls + " disabled:opacity-50"} style={{ borderColor: BORDER, background: "transparent", color: INK }} defaultValue={player.phone ?? ""} disabled />
          </div>
        </div>
      </div>

      {/* KYC: Identity verification */}
      <KycCard
        playerId={playerId}
        kyc={kycVerification}
        onMockSubmit={(passportFile, selfieFile) => {
          const kycId = `kyc-${nanoid(8)}`;
          const now = new Date().toISOString();
          setState((prev) => ({
            ...prev,
            kycVerifications: [
              ...prev.kycVerifications,
              {
                id: kycId,
                playerId,
                passportImageKey: `mock/kyc/passport/${playerId}.jpg`,
                selfieImageKey: selfieFile ? `mock/kyc/selfie/${playerId}.jpg` : undefined,
                status: "pending" as const,
                createdAt: now,
              },
            ],
          }));
          toast("本人確認書類を提出しました。管理者の審査をお待ちください。", "success");
        }}
      />

      {/* Stage 2: Promo application */}
      <Tier2Card
        player={player}
        application={application}
        shopApprovals={shopApprovals}
        onMockSubmit={(countryId, visitStart, visitEnd) => {
          const appId = `pa-${nanoid(8)}`;
          const now = new Date().toISOString();
          setState((prev) => ({
            ...prev,
            players: prev.players.map((p) =>
              p.id === playerId ? { ...p, registrationStage: "tier2_applied" } : p
            ),
            promoApplications: [
              ...prev.promoApplications,
              {
                id: appId,
                playerId,
                countryId,
                passportImageKey: "mock/passport/" + playerId + ".jpg",
                flightTicketImageKey: "mock/flight/" + playerId + ".jpg",
                visitStartDate: visitStart,
                visitEndDate: visitEnd,
                adminStatus: "pending",
                createdAt: now,
              },
            ],
          }));
          toast("プロモ申込を送信しました。管理者承認をお待ちください。", "success");
        }}
      />

      {/* Stage 3: Player cards */}
      <PlayerCardsCard
        playerId={playerId}
        approvedRooms={approvedRooms}
        onRegister={async (roomId, cardNumber) => {
          const res = await registerPlayerCard(roomId, cardNumber);
          if (!res.success) {
            toast(res.error || "カード番号の保存に失敗しました", "danger");
            return;
          }
          setState((prev) => {
            const now = new Date().toISOString();
            const existing = prev.playerCards.find((pc) => pc.playerId === playerId && pc.roomId === roomId);
            const newCards = existing
              ? prev.playerCards.map((pc) => (pc.id === existing.id ? { ...pc, cardNumber } : pc))
              : [
                  ...prev.playerCards,
                  {
                    id: res.data?.cardId || `pc-${nanoid(8)}`,
                    playerId,
                    roomId,
                    cardNumber,
                    registeredByActorType: "player" as const,
                    registeredByActorId: playerId,
                    createdAt: now,
                  },
                ];
            return {
              ...prev,
              playerCards: newCards,
              players: prev.players.map((p) =>
                p.id === playerId && p.registrationStage !== "tier3"
                  ? { ...p, registrationStage: "tier3" }
                  : p
              ),
            };
          });
          toast("プレイヤーズカード番号を保存しました", "success");
        }}
      />

      {/* Availability link */}
      <div
        className="rounded-[6px] border px-6 py-6 mb-6"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>AVAILABILITY</p>
        <h3 className="text-[18px] font-bold mb-1">稼働可能日</h3>
        <p className="text-[13px] opacity-50 mb-4">プレイ予定の期間と時間帯を登録</p>
        <Link href="/player/availability">
          <button
            className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
          >
            稼働可能日を管理する
          </button>
        </Link>
      </div>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </div>
  );
}

function StepBadge({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  const bg = done ? PINK : active ? SURFACE_MUTED : "#22262E";
  const fg = done ? "#fff" : active ? INK : "#999";
  return (
    <span
      className="inline-flex items-center h-7 px-3 rounded-full text-[11px] font-black tracking-[0.08em]"
      style={{ background: bg, color: fg }}
    >
      {label}
    </span>
  );
}
