"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { MockResetButton } from "@/components/mock-reset-button";
import { KycCard } from "./_components/kyc-card";
import { Tier2Card } from "./_components/tier2-card";
import { PlayerCardsCard } from "./_components/player-cards-card";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { getMyPlayerProfile } from "@/lib/actions/players";
import { getMyKycVerification } from "@/lib/actions/kyc";
import { getApprovedRoomsForPlayer } from "@/lib/actions/sessions";

export default function ProfilePage() {
  const { state, setState } = useMockStore();
  const { auth } = state;

  const [player, setPlayer] = useState<any>(null);
  const [kycVerification, setKycVerification] = useState<any>(null);
  const [application, setApplication] = useState<any>(null);
  const [shopApprovals, setShopApprovals] = useState<any[]>([]);
  const [approvedRooms, setApprovedRooms] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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

  async function loadProfile() {
    setIsLoading(true);
    try {
      const [profileData, kycData, approvedRoomsData] = await Promise.all([
        getMyPlayerProfile(),
        getMyKycVerification(),
        getApprovedRoomsForPlayer(playerId),
      ]);
      setPlayer(profileData);
      setKycVerification(kycData);
      setApprovedRooms(approvedRoomsData);

      const res = await fetch("/api/promo/me");
      const promoData = await res.json();
      if (promoData?.application) {
        setApplication(promoData.application);
        setShopApprovals(promoData.application.shopApprovals ?? []);
      } else {
        setApplication(null);
        setShopApprovals([]);
      }
    } catch (e) {
      toast("プロファイル情報の取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (playerId) {
      loadProfile();
    }
  }, [playerId]);

  if (isLoading || !player) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
        <p className="text-center text-[#6B7280]">読み込み中...</p>
      </div>
    );
  }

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
        onMockSubmit={() => {
          loadProfile();
        }}
      />

      {/* Stage 2: Promo application */}
      <Tier2Card
        player={player}
        application={application}
        shopApprovals={shopApprovals}
        onMockSubmit={() => {
          loadProfile();
        }}
      />

      {/* Stage 3: Player cards */}
      <PlayerCardsCard
        playerId={playerId}
        approvedRooms={approvedRooms}
        onRegister={async (roomId, cardNumber) => {
          const res = await registerPlayerCard(playerId, roomId, cardNumber);
          if (!res.success) {
            toast(res.error || "カード番号の保存に失敗しました", "danger");
            return;
          }
          toast("プレイヤーズカード番号を保存しました", "success");

          // クライアントモックストアの同期
          setState((prev) => {
            const exists = prev.playerCards.some(
              (c) => c.playerId === playerId && c.roomId === roomId
            );
            const newCard = {
              id: res.data?.cardId || `card-${playerId}-${roomId}`,
              playerId,
              roomId,
              cardNumber,
              registeredByActorType: "player" as const,
              registeredByActorId: playerId,
              createdAt: new Date().toISOString(),
            };
            const updatedCards = exists
              ? prev.playerCards.map((c) =>
                  c.playerId === playerId && c.roomId === roomId ? newCard : c
                )
              : [...prev.playerCards, newCard];

            const updatedPlayers = prev.players.map((p) =>
              p.id === playerId ? { ...p, registrationStage: "tier3" as const } : p
            );

            return {
              ...prev,
              playerCards: updatedCards,
              players: updatedPlayers,
            };
          });

          await loadProfile();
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
