"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { fetchJson } from "@/lib/api/fetch-json";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { registerPlayerCard } from "@/lib/actions/player-cards";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { PlayerPlayTimeSummary } from "@/components/player/player-play-time-summary";
import { getRoomById } from "@/lib/mock-store/selectors";
import { formatJst, formatJstDate } from "@/lib/time/format";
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
  email: string | null;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  lastActiveAt: string | null;
};

// ponytail: 最大 20×100 人まで順に取得。超える店舗が出たらサーバー側検索＋「もっと見る」へ移す。
const SHOP_LIST_PAGE_SIZE = 100;
const SHOP_LIST_MAX_PAGES = 20;

export default function ShopPlayersPage() {
  const { state } = useMockStore();
  const auth = state.auth;
  const isShopStaff = auth.role === "shop_staff";
  const roomId = isShopStaff ? auth.roomId : "";
  const [query, setQuery] = useState("");
  const [dbPlayers, setDbPlayers] = useState<PlayerRow[]>([]);
  const [availabilities, setAvailabilities] = useState<any[]>([]);
  const [playerCards, setPlayerCards] = useState<any[]>([]);
  const [detailPlayer, setDetailPlayer] = useState<PlayerRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shopRoom, setShopRoom] = useState<{ id: string; name: string; countryId: string } | null>(null);

  // 国フィルタは seed ではなくサーバーが返す自店舗情報を使う。
  const shopCountryId = shopRoom?.countryId;

  const fetchData = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    type ShopListPage = {
      room?: { id: string; name: string; countryId: string };
      players?: typeof dbPlayers;
      availabilities?: typeof availabilities;
      playerCards?: typeof playerCards;
      nextCursor?: string | null;
    };
    // 画面側で検索・絞り込みするため、cursor で全ページを順に取得する。
    const loadAllPages = async () => {
      const pages: ShopListPage[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < SHOP_LIST_MAX_PAGES; i++) {
        const params = new URLSearchParams({ pageSize: String(SHOP_LIST_PAGE_SIZE) });
        if (cursor) params.set("cursor", cursor);
        const page: ShopListPage = await fetchJson<ShopListPage>(`/api/players/shop-list?${params}`);
        pages.push(page);
        cursor = page?.nextCursor ?? null;
        if (!cursor) break;
      }
      if (cursor) console.warn(`[shop/players] ${SHOP_LIST_MAX_PAGES * SHOP_LIST_PAGE_SIZE}人を超えるため先頭分のみ表示しています`);
      return pages;
    };
    loadAllPages()
      .then((pages) => {
        const room = pages[0]?.room;
        if (room) setShopRoom(room);
        setDbPlayers(pages.flatMap((page) => page?.players ?? []));
        setAvailabilities(pages.flatMap((page) => page?.availabilities ?? []));
        setPlayerCards(pages.flatMap((page) => page?.playerCards ?? []));
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, []);

  // fetchData は useCallback([]) で不変。ref 経由で参照して、
  // effect の deps を guard 対象（isShopStaff / roomId）だけに保つ（W-05）。
  const fetchDataRef = useRef(fetchData);

  useEffect(() => {
    if (!isShopStaff || !roomId) return;
    fetchDataRef.current();
  }, [isShopStaff, roomId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return dbPlayers;
    return dbPlayers.filter((p) =>
      [p.screenName, p.realNameAlpha, p.email].some((v) => (v ?? "").toLowerCase().includes(q))
    );
  }, [dbPlayers, query]);

  if (!isShopStaff) return null;

  return (
    <PageContainer>
      <PageHeader
        title="プレイヤー"
        description="自店舗で稼働履歴のある、または自店舗対象のプロモが管理者承認済みのプレイヤーを表示します"
      />

      <Card className="mb-4 !p-3">
        {/* 狭い画面でプレースホルダがグリフ途中で切れるため、省略記号で切る。 */}
        <Input
          className="min-w-0 text-ellipsis"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="スクリーンネーム / 実名 / メールアドレスで検索"
        />
      </Card>

      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={fetchData} disabled={loading} />
      )}

      {loading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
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
              // JST基準の「今日」で判定する（他の日付表示(formatJstDate)と揃える）。
              // UTC日付のままだとJST 00:00-08:59に1日ずれて既に終了した予定が残ってしまう。
              const todayJstDate = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
              const upcoming = avails.filter((a) => a.endDate >= todayJstDate);
              const stage = p.registrationStage as RegistrationStage;
              const card = playerCards.find((c) => c.playerId === p.id);
              return (
                <TR key={p.id}>
                  <TD>
                    <div className="font-bold text-[color:var(--ink-1)]">{p.screenName}</div>
                    <div className="text-[11px] text-[color:var(--ink-4)]">{p.realNameAlpha}</div>
                  </TD>
                  <TD>{p.email ?? "—"}</TD>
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
                      <span className="text-[12px] text-[color:var(--ink-4)]">-</span>
                    ) : (
                      <div className="space-y-1.5">
                        {upcoming.slice(0, 2).map((a) => (
                          <div key={a.id} className="text-[11px] flex items-center flex-wrap gap-1">
                            <span className="text-[color:var(--ink-1)] shrink-0">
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
                          <span className="text-[11px] text-[color:var(--ink-4)] block">{`他${upcoming.length - 2}件`}</span>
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
            <dl className="grid gap-3 rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4 sm:grid-cols-3">
              <div>
                <dt className="text-[10px] font-bold text-[color:var(--ink-4)]">スクリーンネーム</dt>
                <dd className="mt-1 font-bold text-[color:var(--ink-1)]">{detailPlayer.screenName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold text-[color:var(--ink-4)]">本名</dt>
                <dd className="mt-1 font-bold text-[color:var(--ink-1)]">{detailPlayer.realNameAlpha}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold text-[color:var(--ink-4)]">メールアドレス</dt>
                <dd className="mt-1 break-words text-[color:var(--ink-1)]">{detailPlayer.email ?? "—"}</dd>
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
