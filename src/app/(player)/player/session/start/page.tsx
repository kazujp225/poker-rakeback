"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, CREAM, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { z } from "zod";
import {
  zRateAmount,
  zRateLabel,
  zSeatNo,
} from "@/lib/validations/common";
import {
  getActiveSessionOfPlayer,
  getApprovedRoomsForPlayer,
  getRoomsInCountry,
  getTablesInRoom,
} from "@/lib/mock-store/selectors";

const startSessionSchema = z.object({
  roomId: z.string().min(1, "ルームを選択"),
  tableId: z.string().min(1, "テーブルを選択"),
  seatNo: zSeatNo,
  rateLabel: zRateLabel,
  rateAmount: zRateAmount,
});

const selectStyle = {
  borderColor: BORDER,
  background: "transparent",
  color: INK,
} as const;

const inputCls = "w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none focus:ring-2 focus:ring-[#E8192C]/30";

export default function SessionStartPage() {
  const router = useRouter();
  const { state, setState } = useMockStore();
  const { auth } = state;

  const approvedRooms = auth.role === "player" ? getApprovedRoomsForPlayer(state, auth.playerId) : [];
  const active = auth.role === "player" ? getActiveSessionOfPlayer(state, auth.playerId) : undefined;

  const defaultCountry = approvedRooms[0]
    ? state.rooms.find((r) => r.id === approvedRooms[0].id)?.countryId ?? ""
    : "";
  const [countryId, setCountryId] = useState(defaultCountry);
  const [roomId, setRoomId] = useState(approvedRooms[0]?.id ?? "");
  const [tableId, setTableId] = useState("");
  const [seatNo, setSeatNo] = useState<number>(1);
  const [rateLabel, setRateLabel] = useState("1/2 NL");
  const [rateAmount, setRateAmount] = useState<number>(200);

  const selectableRooms = useMemo(
    () => getRoomsInCountry(state, countryId).filter((r) => approvedRooms.some((ar) => ar.id === r.id)),
    [state, countryId, approvedRooms]
  );
  const selectableTables = useMemo(() => (roomId ? getTablesInRoom(state, roomId) : []), [state, roomId]);
  const room = state.rooms.find((r) => r.id === roomId);
  const country = state.countries.find((c) => c.id === (room?.countryId ?? countryId));

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          プレイヤーとしてログインしてください。
        </div>
      </div>
    );
  }

  if (approvedRooms.length === 0) {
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

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (active) {
      toast("既にアクティブなセッションがあります", "danger");
      return;
    }
    const parsed = startSessionSchema.safeParse({
      roomId,
      tableId,
      seatNo,
      rateLabel,
      rateAmount,
    });
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      toast(first?.message ?? "入力内容に不備があります", "danger");
      return;
    }
    const now = new Date().toISOString();
    const sessionId = `ses-${nanoid(8)}`;
    if (auth.role !== "player") return;
    const playerId = auth.playerId;
    setState((prev) => ({
      ...prev,
      sessions: [
        ...prev.sessions,
        {
          id: sessionId,
          playerId,
          roomId,
          status: "active",
          startedAt: now,
          currentTableId: tableId,
          currentRateLabel: rateLabel,
          currentRateAmountMinor: rateAmount,
          currentCurrencyCode: country?.currencyCode,
          currentSeatNo: seatNo,
          createdAt: now,
        },
      ],
      sessionEvents: [
        ...prev.sessionEvents,
        {
          id: `se-${nanoid(8)}`,
          sessionId,
          eventType: "start",
          occurredAt: now,
          tableId,
          rateLabel,
          rateAmountMinor: rateAmount,
          currencyCode: country?.currencyCode,
          seatNo,
          performedByActorType: "player",
          performedByActorId: playerId,
        },
      ],
    }));
    toast("稼働を開始しました", "success");
    router.push("/player/session/active");
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Start</h1>
        <p className="text-[13px] mt-2 opacity-60">店舗・テーブル・レート・席を入力</p>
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
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* ポーカールーム */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              ポーカールーム（承認済のみ） <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              style={selectStyle}
              value={roomId}
              onChange={(e) => { setRoomId(e.target.value); setTableId(""); }}
            >
              <option value="">選択してください</option>
              {selectableRooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            {selectableRooms.length === 0 && countryId && (
              <p className="text-[12px] mt-1" style={{ color: "#c62828" }}>この国に承認済みの店舗がありません</p>
            )}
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
              onChange={(e) => setTableId(e.target.value)}
              disabled={!roomId}
            >
              <option value="">選択してください</option>
              {selectableTables.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* 席番号 + レート名 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                席番号 <span className="text-[#c62828]">*</span>
              </label>
              <input
                type="number"
                min={1}
                max={10}
                className={inputCls}
                style={selectStyle}
                value={seatNo}
                onChange={(e) => setSeatNo(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                レート名 <span className="text-[#c62828]">*</span>
              </label>
              <input
                className={inputCls}
                style={selectStyle}
                value={rateLabel}
                onChange={(e) => setRateLabel(e.target.value)}
                placeholder="1/2 NL"
              />
            </div>
          </div>

          {/* レート基準額 */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              レート基準額（{country?.currencyCode ?? "通貨"}、最小単位） <span className="text-[#c62828]">*</span>
            </label>
            <input
              type="number"
              min={0}
              className={inputCls}
              style={selectStyle}
              value={rateAmount}
              onChange={(e) => setRateAmount(Number(e.target.value))}
            />
            <p className="text-[12px] mt-1 opacity-50">店舗側の集計に使われる地域通貨での時間あたりの目安額</p>
          </div>

          {/* Submit */}
          <button
            type="submit"
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          >
            稼働を開始する
          </button>
        </form>
      </div>
    </div>
  );
}
