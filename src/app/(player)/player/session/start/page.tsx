"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  startSession,
  getApprovedRoomsForPlayer,
  getTablesForRoom,
  getRateOptionsForRoom,
  getPlayerOccupiedSeats,
  reportSeatConflict,
  addSeatToTable,
  type PlayerOccupiedSeat,
} from "@/lib/actions/sessions";
import { INK, PINK, headingEn, BORDER, inputCls } from "@/lib/theme";
import { SeatMap } from "@/components/ui/seat-map";
import { toast } from "@/components/ui/toaster";
import { Modal } from "@/components/ui/modal";

type Room = Awaited<ReturnType<typeof getApprovedRoomsForPlayer>>[number];
type Table = Awaited<ReturnType<typeof getTablesForRoom>>[number];
type RateOption = Awaited<ReturnType<typeof getRateOptionsForRoom>>[number];

const selectStyle = {
  borderColor: "rgba(232, 25, 44, 0.3)",
  background: "transparent",
  color: INK,
} as const;

export default function SessionStartPage() {
  const router = useRouter();
  const { data: sessionData, status } = useSession();

  const [rooms, setRooms] = useState<Room[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [rateOptions, setRateOptions] = useState<RateOption[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [occupiedSeats, setOccupiedSeats] = useState<PlayerOccupiedSeat[]>([]);
  const [conflictTarget, setConflictTarget] = useState<PlayerOccupiedSeat | null>(null);
  const [isReportingConflict, setIsReportingConflict] = useState(false);
  const [addSeatOpen, setAddSeatOpen] = useState(false);
  const [isAddingSeat, setIsAddingSeat] = useState(false);

  // 選択状態
  const [countryId, setCountryId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [tableId, setTableId] = useState("");
  const [seatNo, setSeatNo] = useState<number | null>(null);
  const [rateOptionId, setRateOptionId] = useState("");

  const playerId = sessionData?.user?.id ?? "";

  // 承認済みルーム取得
  useEffect(() => {
    if (status !== "authenticated" || !playerId) return;
    setIsLoadingRooms(true);
    getApprovedRoomsForPlayer(playerId).then((r) => {
      setRooms(r);
      if (r.length > 0) {
        const first = r[0];
        setCountryId(first.countryId);
        setRoomId(first.id);
      }
      setIsLoadingRooms(false);
    });
  }, [status, playerId]);

  // ルーム変更時にテーブル・レートを取得
  useEffect(() => {
    if (!roomId) {
      setTables([]);
      setRateOptions([]);
      setOccupiedSeats([]);
      return;
    }
    Promise.all([
      getTablesForRoom(roomId),
      getRateOptionsForRoom(roomId),
      getPlayerOccupiedSeats(roomId),
    ]).then(([t, r, occupied]) => {
      setTables(t);
      setRateOptions(r);
      setOccupiedSeats(occupied);
      setTableId("");
      setSeatNo(null);
      setRateOptionId("");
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

  const filteredRooms = useMemo(
    () => (countryId ? rooms.filter((r) => r.countryId === countryId) : rooms),
    [rooms, countryId]
  );

  const selectedTable = tables.find((t) => t.id === tableId);
  const selectedRate = rateOptions.find((r) => r.id === rateOptionId);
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
          <p className="text-[14px]">承認済みの店舗がありません。プロモ申込を送信し、管理者承認と店舗認証を受けてください。</p>
        </div>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!roomId || !tableId || seatNo === null || !rateOptionId || !selectedRate) {
      toast("全ての項目を選択してください", "danger");
      return;
    }
    setIsSubmitting(true);
    const result = await startSession({
      roomId,
      tableId,
      rateLabel: selectedRate.label,
      rateAmountMinor: selectedRate.amountMinor,
      currencyCode: selectedRate.currencyCode,
      seatNo,
      startedAt: new Date().toISOString(),
    });
    setIsSubmitting(false);

    if (result.success) {
      toast("稼働を開始しました", "success");
      router.push("/player/session/active");
    } else {
      toast(result.error, "danger");
      if (result.error.includes("使用中") || result.error.includes("重複")) {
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

  async function submitAddSeat() {
    if (!selectedTable) return;
    setIsAddingSeat(true);
    const result = await addSeatToTable(selectedTable.id);
    if (result.success) {
      setTables((current) =>
        current.map((table) =>
          table.id === selectedTable.id
            ? { ...table, seatCount: result.data.seatCount }
            : table,
        ),
      );
      setAddSeatOpen(false);
      toast(`席 #${result.data.seatCount} を追加しました`, "success");
    } else {
      toast(result.error, "danger");
    }
    setIsAddingSeat(false);
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Start</h1>
        <p className="text-[13px] mt-2 opacity-60">店舗・テーブル・レート・席をタップで選択</p>
      </div>

      <div
        className="rounded-[6px] border px-6 py-8 max-w-[560px]"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <form onSubmit={submit} className="space-y-5">
          {/* 訪問国 */}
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

          {/* ポーカールーム */}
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

          {/* レート */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              レート <span className="text-[#c62828]">*</span>
            </label>
            {rateOptions.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {rateOptions.map((ro) => (
                  <button
                    key={ro.id}
                    type="button"
                    onClick={() => setRateOptionId(ro.id)}
                    className="rounded-[4px] border px-3 py-3 text-left transition-colors"
                    style={{
                      borderColor: rateOptionId === ro.id ? PINK : "rgba(232, 25, 44, 0.3)",
                      background: rateOptionId === ro.id ? "rgba(232,25,44,0.08)" : "transparent",
                      color: INK,
                    }}
                  >
                    <div className="text-[14px] font-black">{ro.label}</div>
                    <div className="text-[11px] mt-0.5" style={{ opacity: 0.5 }}>{ro.currencyCode} {ro.amountMinor}</div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px]" style={{ opacity: 0.5 }}>
                {roomId ? "このルームにレートが登録されていません" : "ルームを選択してください"}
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
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setAddSeatOpen(true)}
                    disabled={selectedTable.seatCount >= 20}
                    className="rounded-full border px-4 py-2 text-[11px] font-black transition-opacity hover:opacity-80 disabled:opacity-40"
                    style={{ borderColor: BORDER, background: "transparent", color: INK }}
                  >
                    ＋ 席を追加する
                  </button>
                </div>
              </>
            ) : (
              <p className="text-[12px]" style={{ opacity: 0.5 }}>テーブルを選択してください</p>
            )}
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          >
            {isSubmitting ? "処理中..." : "稼働を開始する"}
          </button>
        </form>
      </div>

      <Modal
        open={addSeatOpen}
        onClose={() => {
          if (!isAddingSeat) setAddSeatOpen(false);
        }}
        title="席を追加する"
        footer={
          <>
            <button
              type="button"
              className="rounded-full border px-5 py-2 text-[13px] font-bold"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setAddSeatOpen(false)}
              disabled={isAddingSeat}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="rounded-full border px-5 py-2 text-[13px] font-bold disabled:opacity-50"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
              onClick={submitAddSeat}
              disabled={
                isAddingSeat ||
                !selectedTable ||
                selectedTable.seatCount >= 20
              }
            >
              {isAddingSeat ? "追加中..." : "1席追加する"}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-[13px]">
          <p className="font-bold" style={{ color: INK }}>
            {selectedTable?.name ?? "選択中のテーブル"}
          </p>
          <p>
            現在の{selectedTable?.seatCount ?? 0}席に、新しい席
            #{(selectedTable?.seatCount ?? 0) + 1}を追加します。
          </p>
          <p className="text-[11px] opacity-60">
            実際に店舗で席が増えた場合のみ追加してください。最大20席まで登録できます。
          </p>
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
