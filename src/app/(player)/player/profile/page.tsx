"use client";

import { useState } from "react";
import Link from "next/link";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, YELLOW, CREAM, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { MockResetButton } from "@/components/mock-reset-button";
import { zCardNumber, zIsoDate } from "@/lib/validations/common";
import type { Player, PromoApplication } from "@/lib/mock-store/types";
import {
  getApprovedRoomsForPlayer,
  getPlayerCardForRoom,
  getShopApprovalsForApplication,
} from "@/lib/mock-store/selectors";

const inputCls = "w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none focus:ring-2 focus:ring-[#E8192C]/30";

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

      {/* Stage 2: Promo application */}
      <Tier2Card
        player={player}
        application={application}
        shopApprovals={shopApprovals}
        onSubmit={(countryId, visitStart, visitEnd) => {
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
        onRegister={(roomId, cardNumber) => {
          setState((prev) => {
            const now = new Date().toISOString();
            const existing = prev.playerCards.find((pc) => pc.playerId === playerId && pc.roomId === roomId);
            const newCards = existing
              ? prev.playerCards.map((pc) => (pc.id === existing.id ? { ...pc, cardNumber } : pc))
              : [
                  ...prev.playerCards,
                  {
                    id: `pc-${nanoid(8)}`,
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
  const bg = done ? PINK : active ? YELLOW : "#22262E";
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

function Tier2Card({
  player,
  application,
  shopApprovals,
  onSubmit,
}: {
  player: Player;
  application: PromoApplication | undefined;
  shopApprovals: Array<{
    id: string;
    roomId: string;
    shopStatus: "pending" | "approved" | "rejected";
    rejectReason?: string;
  }>;
  onSubmit: (countryId: string, visitStart: string, visitEnd: string) => void;
}) {
  const { state } = useMockStore();
  const [countryId, setCountryId] = useState("c-ph");
  const [visitStart, setVisitStart] = useState("");
  const [visitEnd, setVisitEnd] = useState("");
  const [passport, setPassport] = useState<string>("");
  const [flight, setFlight] = useState<string>("");

  const hasActive = application !== undefined;
  const approvedCount = shopApprovals.filter((sa) => sa.shopStatus === "approved").length;
  const totalCount = shopApprovals.length;

  function handleFile(e: React.ChangeEvent<HTMLInputElement>, setter: (s: string) => void) {
    const file = e.target.files?.[0];
    if (!file) return;
    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
    if (file.size > MAX_FILE_SIZE) {
      toast("ファイルは10MB以下にしてください", "danger");
      return;
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast("JPEG / PNG / WebP のみ対応しています", "danger");
      return;
    }
    setter(file.name);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!visitStart || !visitEnd || !passport || !flight) {
      toast("すべての項目を入力してください", "danger");
      return;
    }
    if (!zIsoDate.safeParse(visitStart).success || !zIsoDate.safeParse(visitEnd).success) {
      toast("日付形式が正しくありません", "danger");
      return;
    }
    if (visitEnd <= visitStart) {
      toast("終了日は開始日より後にしてください", "danger");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (visitStart < today) {
      toast("訪問予定日は今日以降を指定してください", "danger");
      return;
    }
    onSubmit(countryId, visitStart, visitEnd);
    setVisitStart("");
    setVisitEnd("");
    setPassport("");
    setFlight("");
  }

  const statusBadge = hasActive
    ? application?.adminStatus === "approved"
      ? { text: "管理者承認済", bg: "#e6f9ec", fg: "#00772f" }
      : { text: "管理者承認待ち", bg: YELLOW, fg: INK }
    : { text: "未申込", bg: "#22262E", fg: "#999" };

  return (
    <div
      className="rounded-[6px] border px-6 py-6 mb-6"
      style={{ borderColor: BORDER, background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 2</p>
        <span
          className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
          style={{ background: statusBadge.bg, color: statusBadge.fg }}
        >
          {statusBadge.text}
        </span>
      </div>
      <h3 className="text-[18px] font-bold mb-1">プロモ申込</h3>
      <p className="text-[13px] opacity-50 mb-4">パスポート・フライトチケット画像を提出し、管理者承認と対象店舗の認証を受けます</p>

      {hasActive && application ? (
        <div className="space-y-4">
          <div className="text-[14px]">
            訪問予定: <strong>{application.visitStartDate} 〜 {application.visitEndDate}</strong>
          </div>
          <div
            className="rounded-[3px] border px-4 py-3"
            style={{
              borderColor: application.adminStatus === "approved" ? "#00772f" : YELLOW,
              background: application.adminStatus === "approved" ? "#e6f9ec" : CREAM,
            }}
          >
            <p className="text-[13px]">
              管理者承認: {application.adminStatus === "approved" ? "完了" : "確認中"}　／
              店舗認証: {approvedCount}/{totalCount} 店舗
            </p>
          </div>
          <div>
            <p className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>SHOP APPROVALS</p>
            <div className="rounded-[3px] border overflow-hidden" style={{ borderColor: BORDER + "30" }}>
              {shopApprovals.map((sa) => {
                const room = state.rooms.find((r) => r.id === sa.roomId);
                const badge =
                  sa.shopStatus === "approved"
                    ? { text: "承認", bg: "#e6f9ec", fg: "#00772f" }
                    : sa.shopStatus === "pending"
                    ? { text: "認証待ち", bg: YELLOW, fg: INK }
                    : { text: `却下${sa.rejectReason ? `（${sa.rejectReason}）` : ""}`, bg: "#fce4ec", fg: "#c62828" };
                return (
                  <div
                    key={sa.id}
                    className="flex items-center justify-between px-4 py-3 border-b last:border-b-0"
                    style={{ borderColor: BORDER + "15" }}
                  >
                    <span className="text-[14px]">{room?.name ?? sa.roomId}</span>
                    <span
                      className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
                      style={{ background: badge.bg, color: badge.fg }}
                    >
                      {badge.text}
                    </span>
                  </div>
                );
              })}
              {shopApprovals.length === 0 && (
                <div className="px-4 py-4 text-center text-[13px] opacity-50">対象店舗がありません</div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              訪問予定国 <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={countryId}
              onChange={(e) => setCountryId(e.target.value)}
            >
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問開始日 <span className="text-[#c62828]">*</span>
              </label>
              <input
                type="date"
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                value={visitStart}
                onChange={(e) => setVisitStart(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問終了日 <span className="text-[#c62828]">*</span>
              </label>
              <input
                type="date"
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                value={visitEnd}
                onChange={(e) => setVisitEnd(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              パスポート顔写真 <span className="text-[#c62828]">*</span>
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: BORDER + "40", background: "transparent" }}
            >
              <input
                type="file"
                accept="image/*"
                className="text-[13px]"
                onChange={(e) => handleFile(e, setPassport)}
              />
            </div>
            <p className="text-[12px] mt-1 opacity-50">{passport ? `選択中: ${passport}` : "JPEG/PNG/WebP、最大10MB"}</p>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              フライトチケット画像 <span className="text-[#c62828]">*</span>
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: BORDER + "40", background: "transparent" }}
            >
              <input
                type="file"
                accept="image/*"
                className="text-[13px]"
                onChange={(e) => handleFile(e, setFlight)}
              />
            </div>
            <p className="text-[12px] mt-1 opacity-50">{flight ? `選択中: ${flight}` : "JPEG/PNG/WebP、最大10MB"}</p>
          </div>
          <button
            type="submit"
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            disabled={player.registrationStage === "tier2_applied"}
          >
            プロモ申込を送信する
          </button>
        </form>
      )}
    </div>
  );
}

function PlayerCardsCard({
  playerId,
  approvedRooms,
  onRegister,
}: {
  playerId: string;
  approvedRooms: Array<{ id: string; name: string }>;
  onRegister: (roomId: string, cardNumber: string) => void;
}) {
  const canRegister = approvedRooms.length > 0;

  const statusBadge = canRegister
    ? { text: "登録可", bg: PINK, fg: "#fff" }
    : { text: "STEP 2 承認後に利用可", bg: "#22262E", fg: "#999" };

  return (
    <div
      className="rounded-[6px] border px-6 py-6 mb-6"
      style={{ borderColor: BORDER, background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 3</p>
        <span
          className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
          style={{ background: statusBadge.bg, color: statusBadge.fg }}
        >
          {statusBadge.text}
        </span>
      </div>
      <h3 className="text-[18px] font-bold mb-1">プレイヤーズカード番号</h3>
      <p className="text-[13px] opacity-50 mb-4">承認された店舗ごとにカード番号を登録</p>

      {!canRegister ? (
        <div
          className="rounded-[3px] border px-4 py-3"
          style={{ borderColor: BORDER + "30", background: "transparent" }}
        >
          <p className="text-[13px]">まだ承認された店舗がありません。プロモ申込の承認が完了するとこの項目が有効になります。</p>
        </div>
      ) : (
        <div className="space-y-3">
          {approvedRooms.map((room) => (
            <PlayerCardRow
              key={room.id}
              room={room}
              playerId={playerId}
              onRegister={onRegister}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PlayerCardRow({
  room,
  playerId,
  onRegister,
}: {
  room: { id: string; name: string };
  playerId: string;
  onRegister: (roomId: string, cardNumber: string) => void;
}) {
  const { state } = useMockStore();
  const existing = getPlayerCardForRoom(state, playerId, room.id);
  const [cardNumber, setCardNumber] = useState(existing?.cardNumber ?? "");

  return (
    <div
      className="rounded-[3px] border px-4 py-4"
      style={{ borderColor: BORDER + "30", background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-3">
        <span className="text-[14px] font-bold">{room.name}</span>
        {existing && (
          <span
            className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
            style={{ background: "#e6f9ec", color: "#00772f" }}
          >
            登録済
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <input
          placeholder="12345678"
          className={inputCls}
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
          value={cardNumber}
          onChange={(e) => setCardNumber(e.target.value)}
        />
        <button
          className="shrink-0 rounded-full border-2 px-5 py-3 text-[13px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
          style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          onClick={() => {
            const parsed = zCardNumber.safeParse(cardNumber);
            if (!parsed.success) {
              toast(parsed.error.issues[0]?.message ?? "カード番号が不正です", "danger");
              return;
            }
            onRegister(room.id, parsed.data);
          }}
          disabled={cardNumber.trim().length === 0 || cardNumber.trim() === existing?.cardNumber}
        >
          保存
        </button>
      </div>
    </div>
  );
}
