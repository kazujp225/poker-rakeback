"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  startSession,
  getActiveSession,
  getApprovedRoomsForPlayer,
  getTablesForRoom,
  getPlayerOccupiedSeats,
  reportSeatConflict,
  type PlayerOccupiedSeat,
} from "@/lib/actions/sessions";
import { INK, PINK, headingEn, BORDER, inputCls } from "@/lib/theme";
import { SeatMap } from "@/components/ui/seat-map";
import { toast } from "@/components/ui/toaster";
import { Modal } from "@/components/ui/modal";
import { fetchJson } from "@/lib/api/fetch-json";

type Room = Awaited<ReturnType<typeof getApprovedRoomsForPlayer>>[number];
type Table = Awaited<ReturnType<typeof getTablesForRoom>>[number];

const selectStyle = {
  borderColor: "rgba(232, 25, 44, 0.3)",
  background: "transparent",
  color: INK,
} as const;

type MyPromoApp = {
  id: string;
  promotionId: string;
  promotionTitle: string;
  promotionVenue: string | null;
  targetAllRooms: boolean;
  targetRoomIds: string[];
  adminStatus: string;
};

export default function SessionStartPage() {
  const router = useRouter();
  const { data: sessionData, status } = useSession();

  const [rooms, setRooms] = useState<Room[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [occupiedSeats, setOccupiedSeats] = useState<PlayerOccupiedSeat[]>([]);
  const [conflictTarget, setConflictTarget] = useState<PlayerOccupiedSeat | null>(null);
  const [isReportingConflict, setIsReportingConflict] = useState(false);

  // 特典選択（このアプリで管理する稼働は特典稼働のみ。通常稼働は廃止）
  const [myPromotions, setMyPromotions] = useState<MyPromoApp[]>([]);
  const [selectedPromoId, setSelectedPromoId] = useState("");

  // 稼働開始ダイアログ & 時間調整
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [minutesOffset, setMinutesOffset] = useState<number>(0);

  // 選択状態
  const [countryId, setCountryId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [tableId, setTableId] = useState("");
  const [seatNo, setSeatNo] = useState<number | null>(null);
  const [selectedRateId, setSelectedRateId] = useState("");

  const playerId = sessionData?.user?.id ?? "";

  // 承認済みルーム & 適用中特典取得
  useEffect(() => {
    if (status !== "authenticated" || !playerId) return;
    setIsLoadingRooms(true);
    Promise.all([
      getActiveSession(playerId),
      getApprovedRoomsForPlayer(playerId),
      fetchJson<{ applications?: MyPromoApp[] }>("/api/promo/me").catch((error: unknown) => {
        // 取得障害で承認済みプロモの選択肢を消さない。
        console.error("[player/session/start] promo applications", error);
        return null;
      }),
    ]).then(([activeSession, r, promoRes]) => {
      if (activeSession) {
        router.replace("/player/session/active");
        return;
      }
      setRooms(r);
      // 特典が紐づいていない申込（promotionId=null / 特典削除済み・旧データ）は
      // 実質「通常稼働」なので、適用する特典の選択肢から除外する。
      // 取得失敗（null）のときは選択肢を空にせず、そのまま維持する。
      const apps = (promoRes?.applications ?? []).filter(
        (a: any) => a.adminStatus === "approved" && a.promotionId
      );
      setMyPromotions(apps);
      if (apps.length > 0) {
        setSelectedPromoId(apps[0].id);
      }

      if (r.length > 0) {
        setCountryId("");
        setRoomId("");
      }
      setIsLoadingRooms(false);
    });
  }, [status, playerId, router]);

  // ルーム変更時にテーブル・レートを取得
  useEffect(() => {
    if (!roomId) {
      setTables([]);
      setOccupiedSeats([]);
      return;
    }
    Promise.all([
      getTablesForRoom(roomId),
      getPlayerOccupiedSeats(roomId),
    ]).then(([t, occupied]) => {
      setTables(t);
      setOccupiedSeats(occupied);
      setTableId("");
      setSeatNo(null);
      setSelectedRateId("");
    });
  }, [roomId]);

  async function refreshOccupiedSeats() {
    if (!roomId) return [];
    const occupied = await getPlayerOccupiedSeats(roomId);
    setOccupiedSeats(occupied);
    return occupied;
  }

  // 国フィルター
  const countries = useMemo(() => {
    const seen = new Set<string>();
    return rooms
      .filter((r) => r.country && !seen.has(r.countryId) && seen.add(r.countryId))
      .map((r) => r.country!);
  }, [rooms]);

  // 選択中特典 & その対象店舗（rooms内に存在するもの）
  const selectedPromo = useMemo(
    () => myPromotions.find((a) => a.id === selectedPromoId) ?? null,
    [myPromotions, selectedPromoId]
  );
  const promoRooms = useMemo(() => {
    if (!selectedPromo || selectedPromo.targetAllRooms) return [] as Room[];
    const ids = new Set(selectedPromo.targetRoomIds);
    return rooms.filter((r) => ids.has(r.id));
  }, [selectedPromo, rooms]);
  // 特典が特定店舗を対象にしていて、店舗が1つに定まるなら自動選択する
  const promoLocksRoom = Boolean(selectedPromo && !selectedPromo.targetAllRooms && promoRooms.length === 1);

  useEffect(() => {
    if (!selectedPromo || selectedPromo.targetAllRooms) return;
    if (promoRooms.length === 1) {
      // 訪問国・ポーカールームを特典の対象店舗から自動設定（毎回選ぶ必要をなくす）
      setCountryId(promoRooms[0].countryId);
      setRoomId(promoRooms[0].id);
    } else if (promoRooms.length > 1) {
      // 複数対象: 国はその範囲に寄せ、店舗は特典対象内から選ばせる
      setCountryId((prev) => (promoRooms.some((r) => r.countryId === prev) ? prev : promoRooms[0].countryId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPromoId, promoRooms.length]);

  const filteredRooms = useMemo(() => {
    // 特典が特定店舗を対象にしている場合は、その店舗だけを選択肢にする
    if (selectedPromo && !selectedPromo.targetAllRooms && promoRooms.length > 0) return promoRooms;
    return countryId ? rooms.filter((r) => r.countryId === countryId) : rooms;
  }, [rooms, countryId, selectedPromo, promoRooms]);

  const selectedTable = tables.find((t) => t.id === tableId);
  // 複数レート対応: rateOptionsがあればそちらを優先、なければrateOptionのみ
  const availableRates = selectedTable
    ? ((selectedTable as any).rateOptions?.length > 0
      ? (selectedTable as any).rateOptions.filter((r: any) => r.status === "active")
      : selectedTable.rateOption?.status === "active" ? [selectedTable.rateOption] : [])
    : [];
  const selectedRate = availableRates.find((r: any) => r.id === selectedRateId)
    ?? (availableRates.length === 1 ? availableRates[0] : null);
  const selectedRoom = rooms.find((r) => r.id === roomId);
  const selectedTableSeats = selectedTable
    ? Array.from({ length: selectedTable.seatCount }, (_, index) => {
        const occupied = occupiedSeats.find(
          (item) => item.tableId === selectedTable.id && item.seatNo === index + 1,
        );
        return {
          seatNo: index + 1,
          status: occupied?.status ?? ("empty" as const),
          playerName: occupied ? (occupied.isOwnSession ? "自分" : "使用中") : undefined,
        };
      })
    : [];

  if (status === "loading" || isLoadingRooms) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "#0B0E11", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${PINK} transparent transparent transparent` }} />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          プレイヤーとしてログインしてください。
        </div>
      </div>
    );
  }

  if (rooms.length === 0 && !isLoadingRooms) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
        <h1 className="text-[40px] md:text-[56px] leading-none mb-6" style={headingEn}>Start</h1>
        <div className="rounded-[6px] border px-6 py-5" style={{ borderColor: BORDER, background: "transparent" }}>
          <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>WARNING</p>
          <p className="text-[14px]">利用できる店舗がありません。特典申込を送信し、管理者の承認を受けてください。</p>
        </div>
      </div>
    );
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!roomId || !tableId || seatNo === null) {
      toast("店舗・テーブル・席を選択してください", "danger");
      return;
    }
    if (!selectedRate) {
      toast("選択したテーブルに固定レートが設定されていません", "danger");
      return;
    }
    setMinutesOffset(0);
    setConfirmOpen(true);
  }

  async function executeStartSession() {
    if (!roomId || !tableId || seatNo === null) return;
    setIsSubmitting(true);
    const targetDate = new Date(Date.now() + minutesOffset * 60 * 1000);

    const result = await startSession({
      roomId,
      tableId,
      seatNo,
      startedAt: targetDate.toISOString(),
    });
    setIsSubmitting(false);

    if (result.success) {
      setConfirmOpen(false);
      toast("稼働を開始しました", "success");
      router.push("/player/session/active");
    } else {
      toast(result.error, "danger");
      if (result.error.includes("使用中") || result.error.includes("重複")) {
        setConfirmOpen(false);
        const occupied = await refreshOccupiedSeats();
        const target = occupied.find(
          (item) => item.tableId === tableId && item.seatNo === seatNo,
        );
        if (target) setConflictTarget(target);
      }
    }
  }

  async function submitConflictReport() {
    if (!conflictTarget) return;
    setIsReportingConflict(true);
    const result = await reportSeatConflict({
      sessionId: conflictTarget.sessionId,
      tableId: conflictTarget.tableId,
      seatNo: conflictTarget.seatNo,
    });

    if (result.success) {
      toast("店舗へ終了押し忘れを報告しました", "success");
      setConflictTarget(null);
      await refreshOccupiedSeats();
    } else {
      toast(result.error, "danger");
      await refreshOccupiedSeats();
      if (result.error.includes("解放")) setConflictTarget(null);
    }
    setIsReportingConflict(false);
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Start</h1>
        <p className="text-[13px] mt-2 opacity-60">店舗・テーブル・席を選択</p>
      </div>

      <div
        className="rounded-[6px] border px-6 py-8 max-w-[560px]"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <form onSubmit={handleFormSubmit} className="space-y-5">
          {/* 適用する特典（このアプリで管理する稼働は特典稼働のみ） */}
          <div className="rounded-[6px] border p-4" style={{ borderColor: `${BORDER}88`, background: "rgba(255,255,255,0.02)" }}>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              適用する特典 <span className="text-[#c62828]">*</span>
            </label>
            {myPromotions.length > 0 ? (
              <select
                className={inputCls + " appearance-none text-[13px]"}
                style={selectStyle}
                value={selectedPromoId}
                onChange={(e) => setSelectedPromoId(e.target.value)}
              >
                {myPromotions.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.promotionTitle}
                    {app.promotionVenue ? `（${app.promotionVenue}）` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-[12px] font-bold text-[#F87171]">
                現在、承認済みの適用中特典がありません。特典に申し込み・承認されると稼働を開始できます。
              </p>
            )}
            {promoLocksRoom && promoRooms[0] && (
              <p className="mt-2 text-[11px] font-bold" style={{ color: "#9CA3AF" }}>
                会場：{promoRooms[0].name}（{promoRooms[0].country?.name}）— 特典から自動選択
              </p>
            )}
          </div>

          {/* 訪問国（特典で店舗が確定する場合は非表示） */}
          {!promoLocksRoom && (
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問国 <span className="text-[#c62828]">*</span>
              </label>
              <select
                className={inputCls + " appearance-none"}
                style={selectStyle}
                value={countryId}
                onChange={(e) => { setCountryId(e.target.value); setRoomId(""); setTableId(""); }}
              >
                <option value="">選択してください</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* ポーカールーム（特典で店舗が確定する場合は非表示） */}
          {!promoLocksRoom && (
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              ポーカールーム <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              style={selectStyle}
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
            >
              <option value="">選択してください</option>
              {filteredRooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          )}

          {/* テーブル */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              テーブル <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none disabled:opacity-40"}
              style={selectStyle}
              value={tableId}
              onChange={(e) => { setTableId(e.target.value); setSeatNo(null); }}
              disabled={!roomId}
            >
              <option value="">選択してください</option>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* テーブルレート */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              レート <span className="text-[#c62828]">*</span>
            </label>
            {availableRates.length > 1 ? (
              <select
                className="w-full rounded-[4px] border px-3 py-3 text-[14px] font-black"
                style={selectStyle}
                value={selectedRateId}
                onChange={(e) => setSelectedRateId(e.target.value)}
              >
                <option value="">レートを選択してください</option>
                {availableRates.map((r: any) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
            ) : selectedRate ? (
              <div
                className="rounded-[4px] border px-3 py-3"
                style={{ borderColor: "rgba(232, 25, 44, 0.3)" }}
                aria-live="polite"
              >
                <div className="text-[14px] font-black">{selectedRate.label}</div>
                <div className="mt-0.5 text-[11px]" style={{ opacity: 0.6 }}>
                  {selectedRate.amountMinor > 0 ? `${selectedRate.amountMinor.toLocaleString()} ${selectedRate.currencyCode}` : selectedRate.currencyCode}
                </div>
              </div>
            ) : (
              <p className="text-[12px]" style={{ opacity: 0.5 }}>
                {selectedTable
                  ? "このテーブルのレートが未設定です。店舗スタッフへ確認してください"
                  : "テーブルを選択するとレートが表示されます"}
              </p>
            )}
          </div>

          {/* 席番号 */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              席番号 <span className="text-[#c62828]">*</span>
            </label>
            {selectedTable ? (
              <>
                <SeatMap
                  seatCount={selectedTable.seatCount}
                  seats={selectedTableSeats}
                  selectedSeat={seatNo}
                  allowOccupied
                  onSelect={(selectedSeatNo) => {
                    const occupied = occupiedSeats.find(
                      (item) =>
                        item.tableId === selectedTable.id &&
                        item.seatNo === selectedSeatNo,
                    );
                    if (occupied) {
                      setConflictTarget(occupied);
                      return;
                    }
                    setSeatNo(selectedSeatNo);
                  }}
                />
              </>
            ) : (
              <p className="text-[12px]" style={{ opacity: 0.5 }}>テーブルを選択してください</p>
            )}
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting || !selectedRate}
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          >
            {isSubmitting ? "処理中..." : "稼働を開始する"}
          </button>
        </form>
      </div>

      {/* 稼働開始確認・時間調整モーダル */}
      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!isSubmitting) setConfirmOpen(false);
        }}
        title="稼働開始の確認"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              type="button"
              className="rounded-full border px-5 py-2 text-[13px] font-bold"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setConfirmOpen(false)}
              disabled={isSubmitting}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="rounded-full border px-6 py-2.5 text-[13px] font-black disabled:opacity-50"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
              onClick={executeStartSession}
              disabled={isSubmitting}
            >
              {isSubmitting ? "開始処理中..." : "この時刻で稼働開始"}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-[13px]">
          <div className="rounded border p-3 space-y-1.5" style={{ borderColor: `${BORDER}66`, background: "rgba(255,255,255,0.02)" }}>
            <div className="flex justify-between text-[12px]">
              <span className="opacity-60">ポーカールーム:</span>
              <span className="font-bold text-[#E5E7EB]">{selectedRoom?.name ?? "-"}</span>
            </div>
            <div className="flex justify-between text-[12px]">
              <span className="opacity-60">座席:</span>
              <span className="font-bold text-[#E5E7EB]">
                {selectedTable?.name ?? "-"} ／ 席 #{seatNo ?? "-"}
              </span>
            </div>
            <div className="flex justify-between text-[12px]">
              <span className="opacity-60">適用レート:</span>
              <span className="font-bold text-[#93B5FF]">
                {selectedRate?.label ?? "-"} ({selectedRate?.amountMinor.toLocaleString()} {selectedRate?.currencyCode})
              </span>
            </div>
          </div>

          <div className="border-t pt-3" style={{ borderColor: `${BORDER}44` }}>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-black" style={{ color: PINK }}>
                ⏰ 稼働開始時刻の調整 (1分単位)
              </label>
              <span className="text-[12px] font-black text-[#93B5FF] tabular-nums">
                {minutesOffset === 0
                  ? "現在時刻"
                  : minutesOffset < 0
                    ? `${Math.abs(minutesOffset)}分前`
                    : `${minutesOffset}分後`}
              </span>
            </div>
            <p className="text-[11px] opacity-60 mb-3">
              スライダーを左右にスクロール（ドラッグ）して自由な時間（-60分〜+60分）を指定できます。
            </p>

            {/* スクロール・スライダーUI (1分刻み) */}
            <div className="px-2 py-3 rounded border" style={{ borderColor: `${BORDER}66`, background: "rgba(0,0,0,0.2)" }}>
              <input
                type="range"
                min={-60}
                max={60}
                step={1}
                value={minutesOffset}
                onChange={(e) => setMinutesOffset(Number(e.target.value))}
                className="w-full h-3 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-pink-500"
              />
              <div className="flex justify-between text-[10px] opacity-50 mt-2 font-bold">
                <span>1時間前 (-60分)</span>
                <button
                  type="button"
                  onClick={() => setMinutesOffset(0)}
                  className="text-pink-400 font-bold underline cursor-pointer hover:text-pink-300"
                >
                  [現在時刻に戻す]
                </button>
                <span>1時間後 (+60分)</span>
              </div>
            </div>

            <div className="mt-3 rounded border p-3 text-center" style={{ borderColor: `${BORDER}66`, background: "rgba(0,0,0,0.3)" }}>
              <div className="text-[10px] font-bold opacity-50">設定される開始時刻</div>
              <div className="text-[22px] font-black text-[#93B5FF] tabular-nums mt-0.5">
                {new Intl.DateTimeFormat("ja-JP", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  timeZone: "Asia/Tokyo",
                }).format(new Date(Date.now() + minutesOffset * 60 * 1000))}
              </div>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={conflictTarget !== null}
        onClose={() => {
          if (!isReportingConflict) setConflictTarget(null);
        }}
        title={`席 #${conflictTarget?.seatNo ?? "-"} は使用中です`}
        footer={
          conflictTarget?.isOwnSession ? (
            <>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                onClick={() => setConflictTarget(null)}
              >
                閉じる
              </button>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold"
                style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
                onClick={() => router.push("/player/session/active")}
              >
                自分の稼働を確認
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                onClick={() => setConflictTarget(null)}
                disabled={isReportingConflict}
              >
                別の席を選ぶ
              </button>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold disabled:opacity-50"
                style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
                onClick={submitConflictReport}
                disabled={isReportingConflict || !!conflictTarget?.conflictReported}
              >
                {isReportingConflict
                  ? "報告中..."
                  : conflictTarget?.conflictReported
                    ? "店舗へ報告済み"
                    : "終了押し忘れを報告"}
              </button>
            </>
          )
        }
      >
        {conflictTarget?.isOwnSession ? (
          <div className="space-y-3 text-[13px]">
            <p>この席は現在の自分の稼働で使用しています。</p>
            <p className="opacity-60">
              終了を押し忘れていた場合は、稼働画面から実際の終了時刻を申請すると席が解放されます。
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-[13px]">
            <p>別のプレイヤーの稼働が残っているため、この席では開始できません。</p>
            <p className="opacity-60">
              終了の押し忘れと思われる場合は店舗へ報告してください。店舗画面に重複警告が表示され、スタッフが確認して席を解放できます。
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
