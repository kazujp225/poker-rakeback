"use client";

import { useState } from "react";
import Link from "next/link";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { FieldHelp, FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Alert } from "@/components/ui/alert";
import { toast } from "@/components/ui/toaster";
import type { Player, PromoApplication } from "@/lib/mock-store/types";
import {
  getApprovedRoomsForPlayer,
  getPlayerCardForRoom,
  getShopApprovalsForApplication,
} from "@/lib/mock-store/selectors";

export default function ProfilePage() {
  const { state, setState } = useMockStore();
  const { auth } = state;

  if (auth.role !== "player") {
    return (
      <PageContainer>
        <Card><p>プレイヤーとしてログインしてください。</p></Card>
      </PageContainer>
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
    <PageContainer>
      <PageHeader title="マイページ" description="3段階登録の進捗と各種設定" />

      {/* 進捗ステップ（軽量版: テキストベース） */}
      <Card className="mb-4">
        <h3 className="text-[15px] font-bold mb-3">登録ステータス</h3>
        <div className="flex items-center gap-2 flex-wrap">
          <StepBadge label="①仮登録" active done />
          <span className="text-[#d6d6d6]">→</span>
          <StepBadge
            label="②プロモ申込"
            active={player.registrationStage !== "tier1"}
            done={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
          />
          <span className="text-[#d6d6d6]">→</span>
          <StepBadge
            label="③プレイヤーズカード"
            active={player.registrationStage === "tier2_approved" || player.registrationStage === "tier3"}
            done={player.registrationStage === "tier3"}
          />
        </div>
      </Card>

      {/* ①仮登録 カード */}
      <Card className="mb-4">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>①仮登録情報</CardTitle>
            <StatusTag tone="success">完了</StatusTag>
          </div>
          <CardDescription>登録時に入力した基本情報</CardDescription>
        </CardHeader>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <FieldLabel>本名（アルファベット）</FieldLabel>
            <Input defaultValue={player.realNameAlpha} disabled />
          </div>
          <div>
            <FieldLabel>スクリーンネーム</FieldLabel>
            <Input defaultValue={player.screenName} disabled />
          </div>
          <div>
            <FieldLabel>メール</FieldLabel>
            <Input defaultValue={player.email} disabled />
          </div>
          <div>
            <FieldLabel>電話番号（任意）</FieldLabel>
            <Input defaultValue={player.phone ?? ""} disabled />
          </div>
        </div>
      </Card>

      {/* ②プロモ申込 カード */}
      <Tier2Card
        player={player}
        application={application}
        shopApprovals={shopApprovals}
        onSubmit={(countryId, visitStart, visitEnd) => {
          const appId = `pa-${nanoid(8)}`;
          const now = new Date().toISOString();
          const rooms = state.rooms.filter((r) => r.countryId === countryId && r.status === "active");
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
            shopApprovals: [
              ...prev.shopApprovals,
              ...rooms.map((r) => ({
                id: `sa-${nanoid(8)}`,
                promoApplicationId: appId,
                roomId: r.id,
                shopStatus: "pending" as const,
                createdAt: now,
              })),
            ],
          }));
          toast("プロモ申込を送信しました。管理者承認をお待ちください。", "success");
        }}
      />

      {/* ③プレイヤーズカード カード */}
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

      {/* 稼働可能日 */}
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>稼働可能日</CardTitle>
          <CardDescription>プレイ予定の期間と時間帯を登録</CardDescription>
        </CardHeader>
        <Link href="/player/availability">
          <Button variant="secondary">稼働可能日を管理する</Button>
        </Link>
      </Card>
    </PageContainer>
  );
}

function StepBadge({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <span
      className={
        "inline-flex items-center h-7 px-2 rounded-[6px] text-[12px] font-bold " +
        (done
          ? "bg-[#dff5e6] text-[#00772f]"
          : active
          ? "bg-[#fff4d6] text-[#a86600]"
          : "bg-[#f0f4fa] text-[#8c8989]")
      }
    >
      {done ? "✓ " : ""}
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
    setter(file.name);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!visitStart || !visitEnd || !passport || !flight) {
      toast("すべての項目を入力してください", "danger");
      return;
    }
    onSubmit(countryId, visitStart, visitEnd);
    setVisitStart("");
    setVisitEnd("");
    setPassport("");
    setFlight("");
  }

  return (
    <Card className="mb-4">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>②プロモ申込</CardTitle>
          {hasActive ? (
            application?.adminStatus === "approved" ? (
              <StatusTag tone="success">管理者承認済</StatusTag>
            ) : (
              <StatusTag tone="warning">管理者承認待ち</StatusTag>
            )
          ) : (
            <StatusTag tone="neutral">未申込</StatusTag>
          )}
        </div>
        <CardDescription>パスポート・フライトチケット画像を提出し、管理者承認と対象店舗の認証を受けます</CardDescription>
      </CardHeader>

      {hasActive && application ? (
        <div className="space-y-3">
          <div className="text-[14px] text-[#323232]">
            訪問予定: <strong>{application.visitStartDate} 〜 {application.visitEndDate}</strong>
          </div>
          <Alert tone={application.adminStatus === "approved" ? "success" : "warning"}>
            <div>
              管理者承認: {application.adminStatus === "approved" ? "✓ 完了" : "⏳ 確認中"}　／
              店舗認証: {approvedCount}/{totalCount} 店舗
            </div>
          </Alert>
          <div>
            <h4 className="text-[13px] font-bold mb-2 text-[#595959]">店舗別の認証状況</h4>
            <ul className="divide-y divide-[#e7e7e7] border border-[#e7e7e7] rounded-[8px]">
              {shopApprovals.map((sa) => {
                const room = state.rooms.find((r) => r.id === sa.roomId);
                return (
                  <li key={sa.id} className="flex items-center justify-between px-3 h-11">
                    <span className="text-[14px] text-[#323232]">{room?.name ?? sa.roomId}</span>
                    {sa.shopStatus === "approved" ? (
                      <StatusTag tone="success">承認</StatusTag>
                    ) : sa.shopStatus === "pending" ? (
                      <StatusTag tone="warning">認証待ち</StatusTag>
                    ) : (
                      <StatusTag tone="danger">却下{sa.rejectReason ? `（${sa.rejectReason}）` : ""}</StatusTag>
                    )}
                  </li>
                );
              })}
              {shopApprovals.length === 0 && (
                <li className="px-3 py-3 text-center text-[#8c8989] text-[13px]">対象店舗がありません</li>
              )}
            </ul>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <FormRow>
            <FieldLabel required>訪問予定国</FieldLabel>
            <Select value={countryId} onChange={(e) => setCountryId(e.target.value)}>
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </FormRow>
          <div className="grid grid-cols-2 gap-3">
            <FormRow>
              <FieldLabel required>訪問開始日</FieldLabel>
              <Input type="date" value={visitStart} onChange={(e) => setVisitStart(e.target.value)} />
            </FormRow>
            <FormRow>
              <FieldLabel required>訪問終了日</FieldLabel>
              <Input type="date" value={visitEnd} onChange={(e) => setVisitEnd(e.target.value)} />
            </FormRow>
          </div>
          <FormRow>
            <FieldLabel required>パスポート顔写真</FieldLabel>
            <Input type="file" accept="image/*" onChange={(e) => handleFile(e, setPassport)} />
            <FieldHelp>{passport ? `選択中: ${passport}` : "JPEG/PNG/WebP、最大10MB"}</FieldHelp>
          </FormRow>
          <FormRow>
            <FieldLabel required>フライトチケット画像</FieldLabel>
            <Input type="file" accept="image/*" onChange={(e) => handleFile(e, setFlight)} />
            <FieldHelp>{flight ? `選択中: ${flight}` : "JPEG/PNG/WebP、最大10MB"}</FieldHelp>
          </FormRow>
          <Button type="submit" size="lg" fullWidth disabled={player.registrationStage === "tier2_applied"}>
            プロモ申込を送信する
          </Button>
        </form>
      )}
    </Card>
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
  const { state } = useMockStore();
  const [roomId, setRoomId] = useState(approvedRooms[0]?.id ?? "");
  const [cardNumber, setCardNumber] = useState("");

  const canRegister = approvedRooms.length > 0;

  return (
    <Card className="mb-4">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>③プレイヤーズカード番号</CardTitle>
          {canRegister ? (
            <StatusTag tone="info">登録可</StatusTag>
          ) : (
            <StatusTag tone="neutral">②承認後に利用可</StatusTag>
          )}
        </div>
        <CardDescription>承認された店舗ごとにカード番号を登録</CardDescription>
      </CardHeader>
      {!canRegister ? (
        <Alert tone="info">
          まだ承認された店舗がありません。②プロモ申込の承認が完了するとこの項目が有効になります。
        </Alert>
      ) : (
        <div className="space-y-3">
          {approvedRooms.map((room) => {
            const existing = getPlayerCardForRoom(state, playerId, room.id);
            return (
              <div key={room.id} className="border border-[#e7e7e7] rounded-[8px] p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[14px] font-bold">{room.name}</span>
                  {existing && <StatusTag tone="success">登録済</StatusTag>}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="12345678"
                    defaultValue={existing?.cardNumber ?? ""}
                    onChange={(e) => {
                      if (roomId === room.id) setCardNumber(e.target.value);
                    }}
                    onFocus={() => {
                      setRoomId(room.id);
                      setCardNumber(existing?.cardNumber ?? "");
                    }}
                  />
                  <Button
                    onClick={() => {
                      if (cardNumber.trim().length === 0) {
                        toast("カード番号を入力してください", "danger");
                        return;
                      }
                      onRegister(room.id, cardNumber.trim());
                      setCardNumber("");
                    }}
                    disabled={roomId !== room.id || cardNumber.trim().length === 0}
                  >
                    保存
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

