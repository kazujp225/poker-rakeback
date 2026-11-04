"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, FieldLabel, FormRow } from "@/components/ui/input";
import { StatusTag } from "@/components/ui/status-tag";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { SeatMap } from "@/components/ui/seat-map";
import { fetchJson } from "@/lib/api/fetch-json";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";
import {
  startSession,
  pauseSession,
  resumeSession,
  endSession,
  getActiveSessionWithDetails,
  getAdminActiveSessions,
  getTablesForRoom,
} from "@/lib/actions/sessions";

type ActiveSession = Awaited<ReturnType<typeof getActiveSessionWithDetails>>;
type Table = Awaited<ReturnType<typeof getTablesForRoom>>[number];
type RoomOption = { id: string; name: string; status: string; countryName: string };
type SeatInfo = { seatNo: number; status: "active" | "on_break" | "empty"; playerName?: string };

/**
 * 管理者が特定プレイヤーの稼働を代行操作するパネル。
 * 稼働アクション（開始/中断/再開/終了）は既存のサーバーアクションを playerId 指定で流用する。
 * 管理者は promo 承認ゲートの対象外のため、任意のアクティブ店舗で開始できる。
 */
export function AdminSessionControl({
  playerId,
  promos = [],
}: {
  playerId: string;
  promos?: { id: string; promotionTitle: string }[];
}) {
  const [active, setActive] = useState<ActiveSession>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startAction] = useTransition();

  // 開始フォーム
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [roomId, setRoomId] = useState("");
  const [tables, setTables] = useState<Table[]>([]);
  const [tableId, setTableId] = useState("");
  const [seatNo, setSeatNo] = useState<number | null>(null);
  // 選択中ルームの占有席（他プレイヤーが着席中の席を座席図に表示する）
  const [occupied, setOccupied] = useState<{ tableId: string; seatNo: number; status: "active" | "on_break"; playerName: string }[]>([]);
  const [promoApplicationId, setPromoApplicationId] = useState("");

  const loadActive = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    getActiveSessionWithDetails(playerId)
      .then((session) => setActive(session))
      .catch((error: unknown) =>
        setLoadError(error instanceof Error ? error.message : "稼働状況の取得に失敗しました"),
      )
      .finally(() => setLoading(false));
  }, [playerId]);

  useEffect(() => {
    loadActive();
  }, [loadActive]);

  // 稼働が無いときだけ開始用の店舗一覧を読み込む。
  useEffect(() => {
    if (active) return;
    fetchJson<{ rooms?: RoomOption[] }>("/api/rooms/list")
      .then((data) => setRooms((data?.rooms ?? []).filter((r) => r.status === "active")))
      .catch(() => setRooms([]));
  }, [active]);

  // 店舗選択でテーブルと占有席を読み込む。
  useEffect(() => {
    if (!roomId) {
      setTables([]);
      setTableId("");
      setSeatNo(null);
      setOccupied([]);
      return;
    }
    let cancelled = false;
    Promise.all([getTablesForRoom(roomId), getAdminActiveSessions()])
      .then(([rows, sessions]) => {
        if (cancelled) return;
        setTables(rows);
        setTableId("");
        setSeatNo(null);
        // このルームで着席中の席を tableId+seatNo 単位で保持する。
        setOccupied(
          sessions
            .filter(
              (s) => s.room?.id === roomId && s.table?.id && s.seatNo != null,
            )
            .map((s) => ({
              tableId: s.table!.id,
              seatNo: s.seatNo as number,
              status: (s.status === "on_break" ? "on_break" : "active") as
                | "active"
                | "on_break",
              playerName: s.player?.screenName ?? "",
            })),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setTables([]);
          setOccupied([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const runAction = (action: () => Promise<{ success: boolean; error?: string }>, okMessage: string) => {
    setMessage(null);
    startAction(async () => {
      const res = await action();
      if (res.success) {
        setMessage(okMessage);
        loadActive();
      } else {
        setMessage(res.error ?? "操作に失敗しました");
      }
    });
  };

  const handleStart = () => {
    if (!roomId || !tableId || seatNo == null) {
      setMessage("店舗・テーブル・席を選択してください");
      return;
    }
    if (promos.length > 0 && !promoApplicationId) {
      setMessage("計上する特典を選択してください");
      return;
    }
    runAction(
      () =>
        startSession({
          roomId,
          tableId,
          seatNo,
          startedAt: new Date().toISOString(),
          playerId,
          ...(promoApplicationId ? { promoApplicationId } : {}),
        }),
      "稼働を開始しました",
    );
  };

  const selectedTable = tables.find((t) => t.id === tableId);

  // 選択中テーブルの座席状態（占有席を色分け表示する）。
  const seatList: SeatInfo[] = selectedTable
    ? Array.from({ length: selectedTable.seatCount }, (_, i) => {
        const n = i + 1;
        const taken = occupied.find(
          (o) => o.tableId === selectedTable.id && o.seatNo === n,
        );
        return taken
          ? { seatNo: n, status: taken.status, playerName: taken.playerName }
          : { seatNo: n, status: "empty" as const };
      })
    : [];

  return (
    <Card>
      <SectionHeader
        title="稼働操作（代行）"
        description="管理者がこのプレイヤーの稼働を代行して開始・中断・再開・終了します"
      />

      {message && (
        <div className="mb-3 rounded-md bg-[color:var(--tone-info-bg)] px-3 py-2 text-[12px] text-[color:var(--info-ink)]">
          {message}
        </div>
      )}

      {loadError && <LoadErrorBanner message={loadError} onRetry={loadActive} disabled={loading} />}

      {loading ? (
        <p className="py-6 text-center text-[13px] text-[color:var(--ink-4)]">読み込み中...</p>
      ) : active ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag tone={active.status === "on_break" ? "warning" : "success"}>
              {active.status === "on_break" ? "稼働中（休憩）" : "稼働中"}
            </StatusTag>
            <span className="text-[13px] font-bold text-[color:var(--ink-1)]">
              {active.room?.name}
            </span>
            <span className="text-[12px] text-[color:var(--ink-4)]">
              {active.currentTable?.name}
              {active.currentSeatNo != null ? ` / ${active.currentSeatNo}番席` : ""}
              {active.currentRateLabel ? ` / ${active.currentRateLabel}` : ""}
            </span>
          </div>
          <p className="text-[12px] text-[color:var(--ink-4)]">
            開始: {formatStoreDateTimeYmd(active.startedAt, active.room?.country?.timezone)}
            <span className="ml-2 text-[11px]">店舗の現地時刻</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {active.status === "on_break" ? (
              <Button
                onClick={() => runAction(() => resumeSession(active.id), "稼働を再開しました")}
                disabled={isPending}
              >
                再開する
              </Button>
            ) : (
              <Button
                variant="secondary"
                onClick={() => runAction(() => pauseSession(active.id), "休憩に切り替えました")}
                disabled={isPending}
              >
                休憩にする
              </Button>
            )}
            <Button
              variant="danger"
              onClick={() => runAction(() => endSession(active.id), "稼働を終了しました")}
              disabled={isPending}
            >
              稼働終了
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[12px] text-[color:var(--ink-4)]">
            現在アクティブな稼働はありません。店舗とテーブル・席を選んで稼働を開始できます。
          </p>
          {promos.length > 0 && (
            <FormRow>
              <FieldLabel required>特典</FieldLabel>
              <Select data-testid="admin-session-promo" value={promoApplicationId} onChange={(event) => setPromoApplicationId(event.target.value)}>
                <option value="">選択してください</option>
                {promos.map((promo) => (
                  <option key={promo.id} value={promo.id}>{promo.promotionTitle}</option>
                ))}
              </Select>
            </FormRow>
          )}
          <FormRow>
            <FieldLabel required>店舗</FieldLabel>
            <Select data-testid="admin-session-room" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">選択してください</option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}（{room.countryName}）
                </option>
              ))}
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel required>テーブル</FieldLabel>
            <Select
              data-testid="admin-session-table"
              value={tableId}
              onChange={(e) => setTableId(e.target.value)}
              disabled={!roomId || tables.length === 0}
            >
              <option value="">
                {roomId ? (tables.length === 0 ? "稼働可能なテーブルがありません" : "選択してください") : "先に店舗を選択"}
              </option>
              {tables.map((table) => (
                <option key={table.id} value={table.id}>
                  {table.name}
                  {table.rateOption?.label ? `（${table.rateOption.label}）` : ""}
                </option>
              ))}
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel required>席（座席図から選択）</FieldLabel>
            {selectedTable ? (
              <div data-testid="admin-session-seatmap" className="mt-1">
                <SeatMap
                  seatCount={selectedTable.seatCount}
                  seats={seatList}
                  selectedSeat={seatNo}
                  onSelect={(n) => setSeatNo(n)}
                  maxWidth={420}
                />
                <p className="mt-1 text-center text-[12px] text-[color:var(--ink-4)]">
                  {seatNo != null ? `選択中: ${seatNo}番席` : "空席をタップして選択してください"}
                </p>
              </div>
            ) : (
              <p className="text-[12px] text-[color:var(--ink-4)]">テーブルを選択すると座席図が表示されます</p>
            )}
          </FormRow>
          <Button onClick={handleStart} disabled={isPending || !tableId || seatNo == null}>
            {isPending ? "処理中..." : "稼働開始"}
          </Button>
        </div>
      )}
    </Card>
  );
}
