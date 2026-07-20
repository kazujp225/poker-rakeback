"use client";

import { useEffect, useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { PlayerPlayTimeSummary } from "@/components/player/player-play-time-summary";
import { formatJst, formatJstDate, getRoomById } from "@/lib/mock-store/selectors";
import type { RegistrationStage, TimeSlot } from "@/lib/mock-store/types";

const stageTone: Record<RegistrationStage, "neutral" | "info" | "success" | "warning"> = {
  tier1: "neutral",
  tier2_applied: "warning",
  tier2_approved: "info",
  tier3: "success",
};

const stageLabel: Record<RegistrationStage, string> = {
  tier1: "Tier1 未申請",
  tier2_applied: "Tier2 申請中",
  tier2_approved: "登録完了",
  tier3: "登録完了",
};

const SLOT_LABEL: Record<TimeSlot, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
  night: "深夜",
};

type PlayerRow = {
  id: string;
  email: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  lastActiveAt: string | null;
};

export default function ShopPlayersPage() {
  const { state } = useMockStore();
  const [query, setQuery] = useState("");
  const [dbPlayers, setDbPlayers] = useState<PlayerRow[]>([]);
  const [availabilities, setAvailabilities] = useState<any[]>([]);
  const [playerCards, setPlayerCards] = useState<any[]>([]);
  const [detailPlayer, setDetailPlayer] = useState<PlayerRow | null>(null);
  const [loading, setLoading] = useState(true);

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;
  const room = getRoomById(state, roomId);
  const shopCountryId = room?.countryId;

  const fetchData = () => {
    fetch("/api/players/shop-list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.players) setDbPlayers(data.players);
        if (data?.availabilities) setAvailabilities(data.availabilities);
        if (data?.playerCards) setPlayerCards(data.playerCards);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return dbPlayers;
    return dbPlayers.filter((p) =>
      [p.screenName, p.realNameAlpha, p.email].some((v) => v.toLowerCase().includes(q))
    );
  }, [dbPlayers, query]);

  return (
    <PageContainer>
      <PageHeader
        title="プレイヤー"
        description="自店舗で稼働履歴のある、または自店舗対象のプロモが管理者承認済みのプレイヤーを表示します"
      />

      <Card className="mb-4 !p-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="スクリーンネーム / 実名 / メールアドレスで検索"
        />
      </Card>

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated>
          <THead>
            <TR>
              <TH>スクリーンネーム</TH>
              <TH>実名 (アルファベット)</TH>
              <TH>プレイヤーズカード</TH>
              <TH>稼働予定</TH>
              <TH>登録ステージ</TH>
              <TH>最終活動</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {filtered.length === 0 && (
              <EmptyRow colSpan={7}>該当するプレイヤーがいません</EmptyRow>
            )}
            {filtered.map((p) => {
              const avails = availabilities
                .filter((a) => a.playerId === p.id && (!shopCountryId || a.countryId === shopCountryId))
                .sort((a, b) => (a.startDate > b.startDate ? -1 : 1));
              const upcoming = avails.filter((a) => a.endDate >= new Date().toISOString().slice(0, 10));
              const stage = p.registrationStage as RegistrationStage;
              const card = playerCards.find((c) => c.playerId === p.id);
              return (
                <TR key={p.id}>
                  <TD>
                    <div className="font-bold text-[#E5E7EB]">{p.screenName}</div>
                    <div className="text-[11px] text-[#6B7280]">{p.realNameAlpha}</div>
                  </TD>
                  <TD>{p.email}</TD>
                  <TD>
                    <ShopPlayerCardCell
                      playerId={p.id}
                      roomId={roomId}
                      card={card}
                      onSaveSuccess={fetchData}
                    />
                  </TD>
                  <TD>
                    {upcoming.length === 0 ? (
                      <span className="text-[12px] text-[#6B7280]">-</span>
                    ) : (
                      <div className="space-y-1.5">
                        {upcoming.slice(0, 2).map((a) => (
                          <div key={a.id} className="text-[11px] flex items-center flex-wrap gap-1">
                            <span className="text-[#E5E7EB] shrink-0">
                              {formatJstDate(a.startDate)}〜{formatJstDate(a.endDate)}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {(a.timeSlots || []).map((slot: string) => (
                                <StatusTag key={slot} tone="info">
                                  {SLOT_LABEL[slot as TimeSlot] ?? slot}
                                </StatusTag>
                              ))}
                            </div>
                          </div>
                        ))}
                        {upcoming.length > 2 && (
                          <span className="text-[11px] text-[#6B7280] block">他{upcoming.length - 2}件</span>
                        )}
                      </div>
                    )}
                  </TD>
                  <TD>
                    <StatusTag tone={stageTone[stage] ?? "neutral"}>
                      {stageLabel[stage] ?? stage}
                    </StatusTag>
                  </TD>
                  <TD>{p.lastActiveAt ? formatJst(p.lastActiveAt) : "-"}</TD>
                  <TD className="text-right">
                    <Button size="sm" variant="secondary" onClick={() => setDetailPlayer(p)}>
                      詳細を見る
                    </Button>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={detailPlayer !== null}
        onClose={() => setDetailPlayer(null)}
        title={detailPlayer ? `${detailPlayer.screenName}・プレイヤー詳細` : "プレイヤー詳細"}
        maxWidth="max-w-7xl"
        footer={
          <Button variant="secondary" onClick={() => setDetailPlayer(null)}>
            閉じる
          </Button>
        }
      >
        {detailPlayer && (
          <div className="space-y-5 pb-3">
            <dl className="grid gap-3 rounded-[4px] border border-[#374151] bg-[#111418] p-4 sm:grid-cols-3">
              <div>
                <dt className="text-[10px] font-bold text-[#6B7280]">スクリーンネーム</dt>
                <dd className="mt-1 font-bold text-[#E5E7EB]">{detailPlayer.screenName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold text-[#6B7280]">本名</dt>
                <dd className="mt-1 font-bold text-[#E5E7EB]">{detailPlayer.realNameAlpha}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold text-[#6B7280]">メールアドレス</dt>
                <dd className="mt-1 break-words text-[#E5E7EB]">{detailPlayer.email}</dd>
              </div>
            </dl>
            <PlayerPlayTimeSummary playerId={detailPlayer.id} />
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}

function ShopPlayerCardCell({
  playerId,
  roomId,
  card,
  onSaveSuccess,
}: {
  playerId: string;
  roomId: string;
  card: any;
  onSaveSuccess: () => void;
}) {
  const { state, setState } = useMockStore();
  const [val, setVal] = useState(card?.cardNumber ?? "");
  const [isPending, setIsPending] = useState(false);

  useEffect(() => {
    setVal(card?.cardNumber ?? "");
  }, [card]);

  const hasChanged = val !== (card?.cardNumber ?? "");

  const handleSave = async () => {
    if (!val.trim()) return;
    setIsPending(true);
    try {
      const res = await registerPlayerCard(playerId, roomId, val);
      if (res.success) {
        // モックストアの同期
        setState((prev) => {
          const exists = prev.playerCards.some(
            (c) => c.playerId === playerId && c.roomId === roomId
          );
          const newCard = {
            id: res.data?.cardId || `card-${playerId}-${roomId}`,
            playerId,
            roomId,
            cardNumber: val,
            registeredByActorType: "shop_staff" as const,
            registeredByActorId: state.auth.role === "shop_staff" ? state.auth.staffId : "shop_staff",
            createdAt: new Date().toISOString(),
          };
          const updatedCards = exists
            ? prev.playerCards.map((c) =>
                c.playerId === playerId && c.roomId === roomId ? newCard : c
              )
            : [...prev.playerCards, newCard];

          return {
            ...prev,
            playerCards: updatedCards,
          };
        });

        onSaveSuccess();
      } else {
        alert(res.error || "保存に失敗しました");
      }
    } catch {
      alert("通信エラーが発生しました");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5 max-w-[220px]">
      <Input
        value={val}
        onChange={(e) => setVal(e.target.value)}
        placeholder="未登録"
        disabled={isPending}
        className="!h-8 !py-1 text-[12px] min-w-[100px]"
      />
      <Button
        size="sm"
        disabled={!hasChanged || !val.trim() || isPending}
        onClick={handleSave}
        className="h-8 shrink-0 text-[11px] px-2"
      >
        {isPending ? "保存..." : "保存"}
      </Button>
    </div>
  );
}
