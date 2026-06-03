"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  startSession,
  getApprovedRoomsForPlayer,
  getTablesForRoom,
  getRateOptionsForRoom,
} from "@/lib/actions/sessions";
import { INK, PINK, headingEn, BORDER, inputCls } from "@/lib/theme";
import { SeatMap } from "@/components/ui/seat-map";
import { toast } from "@/components/ui/toaster";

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
    if (!roomId) { setTables([]); setRateOptions([]); return; }
    Promise.all([
      getTablesForRoom(roomId),
      getRateOptionsForRoom(roomId),
    ]).then(([t, r]) => {
      setTables(t);
      setRateOptions(r);
      setTableId("");
      setSeatNo(null);
      setRateOptionId("");
    });
  }, [roomId]);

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
    }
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
              <SeatMap
                seatCount={selectedTable.seatCount}
                selectedSeat={seatNo}
                onSelect={setSeatNo}
              />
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
    </div>
  );
}
