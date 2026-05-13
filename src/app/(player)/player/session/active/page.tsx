"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, YELLOW, CREAM, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import type { SessionEvent, SessionEventType } from "@/lib/mock-store/types";
import { buildSessionEndUpdates, type PointCalculationResult } from "@/lib/points/calculate";
import {
  computePlayMinutes,
  formatDuration,
  formatJst,
  formatMinutes,
  getActiveSessionOfPlayer,
  getRoomById,
  getSessionEvents,
  getTableById,
  getTablesInRoom,
} from "@/lib/mock-store/selectors";

const inputCls = "w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none focus:ring-2 focus:ring-[#E8192C]/30";

export default function ActiveSessionPage() {
  const router = useRouter();
  const { state, setState } = useMockStore();
  const { auth } = state;

  const session = auth.role === "player" ? getActiveSessionOfPlayer(state, auth.playerId) : undefined;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const [transferOpen, setTransferOpen] = useState(false);
  const [seatMoveOpen, setSeatMoveOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          プレイヤーとしてログインしてください。
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p className="mb-4">アクティブなセッションがありません。</p>
          <Link href="/player/session/start">
            <button
              className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            >
              稼働を開始する
            </button>
          </Link>
        </div>
      </div>
    );
  }

  const playerId = auth.playerId;
  const room = getRoomById(state, session.roomId);
  const table = getTableById(state, session.currentTableId);
  const events = getSessionEvents(state, session.id);
  const { playMinutes, breakMinutes } = computePlayMinutes(state, session.id);

  const lastEvent = events.length > 0 ? events[events.length - 1] : undefined;
  const displayMs =
    playMinutes * 60000 +
    (session.status === "active" && lastEvent
      ? (now - new Date(lastEvent.occurredAt).getTime()) % 60000
      : 0);

  function appendEvent(
    eventType: SessionEventType,
    patch: Omit<Partial<SessionEvent>, "eventType"> = {}
  ) {
    const nowIso = new Date().toISOString();
    const id = `se-${nanoid(8)}`;
    setState((prev) => ({
      ...prev,
      sessionEvents: [
        ...prev.sessionEvents,
        {
          id,
          sessionId: session!.id,
          eventType,
          occurredAt: nowIso,
          performedByActorType: "player",
          performedByActorId: playerId,
          ...patch,
        } satisfies SessionEvent,
      ],
    }));
  }

  function onBreak() {
    appendEvent("break");
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session!.id ? { ...s, status: "on_break" } : s)),
    }));
    toast("休憩を開始しました", "info");
  }

  function onResume() {
    appendEvent("resume");
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session!.id ? { ...s, status: "active" } : s)),
    }));
    toast("プレイを再開しました", "success");
  }

  function onTransfer(newTableId: string, newRateLabel: string, newRateAmount: number, newSeat: number) {
    appendEvent("transfer", {
      tableId: newTableId,
      rateLabel: newRateLabel,
      rateAmountMinor: newRateAmount,
      currencyCode: session!.currentCurrencyCode,
      seatNo: newSeat,
    });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === session!.id
          ? {
              ...s,
              currentTableId: newTableId,
              currentRateLabel: newRateLabel,
              currentRateAmountMinor: newRateAmount,
              currentSeatNo: newSeat,
            }
          : s
      ),
    }));
    toast("テーブル移動を記録しました", "success");
  }

  function onSeatChange(newSeat: number) {
    appendEvent("seat_change", { seatNo: newSeat });
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session!.id ? { ...s, currentSeatNo: newSeat } : s)),
    }));
    toast("席を移動しました", "success");
  }

  function onEnd() {
    const nowIso = new Date().toISOString();
    appendEvent("end");

    // setState 外で事前計算（トースト表示用）。setState 内で最新 state から再計算。
    const preCalc = buildSessionEndUpdates(state, {
      playerId,
      sessionId: session!.id,
      now: nowIso,
    });
    const { playMinutes: pm } = computePlayMinutes(state, session!.id);

    setState((prev) => {
      const { playMinutes: latestPm, breakMinutes: latestBm } = computePlayMinutes(prev, session!.id);
      const { newLedger, newAllocations } = buildSessionEndUpdates(prev, {
        playerId,
        sessionId: session!.id,
        now: nowIso,
      });

      return {
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === session!.id
            ? {
                ...s,
                status: "completed",
                endedAt: nowIso,
                totalPlayMinutes: latestPm,
                totalBreakMinutes: latestBm,
                endedByActorType: "player",
                endedByActorId: playerId,
              }
            : s
        ),
        players: prev.players.map((p) =>
          p.id === playerId ? { ...p, lastActiveAt: nowIso } : p
        ),
        ledger: newLedger,
        unapprovedPointAllocations: newAllocations,
      };
    });

    const r = preCalc.result;
    const missionMsg = r.missionConsumptions.length > 0
      ? `ミッション: ${r.totalMissionMinutes}分消化`
      : "";
    const regularMsg = r.regularGrant && r.regularGrant.points > 0
      ? `通常pt: 承認待ち ${r.regularGrant.points}pt`
      : "";
    const detail = [missionMsg, regularMsg].filter(Boolean).join(" / ") || "ポイント対象なし";
    toast(`稼働を終了しました（${formatMinutes(pm)} / ${detail}）`, "success");
    router.push("/player/session");
  }

  const isBreak = session.status === "on_break";

  return (
    <div
      className="min-h-screen px-4 py-10"
      style={{ background: isBreak ? CREAM : "#0B0E11", color: INK }}
    >
      <div className="max-w-3xl mx-auto">
        {/* Status + timer card */}
        <div
          className="rounded-[6px] border-2 px-6 py-8 mb-6"
          style={{
            borderColor: isBreak ? YELLOW : INK,
            background: isBreak ? YELLOW : "#1A1D24",
          }}
        >
          {/* Status + seat */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>STATUS</p>
              <span
                className="inline-block rounded-full px-3 py-1 text-[11px] font-black tracking-[0.18em]"
                style={
                  isBreak
                    ? { background: DARK, color: YELLOW }
                    : { background: PINK, color: "#FFF8F6" }
                }
              >
                {isBreak ? "BREAK" : "ACTIVE"}
              </span>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>SEAT</p>
              <span className="text-[28px] font-bold tabular-nums" style={headingEn}>
                #{session.currentSeatNo}
              </span>
            </div>
          </div>

          {/* Timer */}
          <div className="text-center my-6">
            <p className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>PLAY TIME</p>
            <div
              className="text-[56px] md:text-[72px] tabular-nums leading-none"
              style={headingEn}
            >
              {formatDuration(displayMs)}
            </div>
            <p className="text-[13px] mt-3 opacity-50">
              休憩合計 {formatMinutes(breakMinutes)}
            </p>
          </div>

          {/* Room info */}
          <div className="text-center">
            <p className="text-[14px]">
              <strong>{room?.name}</strong> ／ {table?.name} ／ {session.currentRateLabel}
            </p>
            <p className="text-[12px] mt-1 opacity-50">開始: {formatJst(session.startedAt)}</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="space-y-3 max-w-[520px] mx-auto mb-8">
          {isBreak ? (
            <button
              className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
              onClick={onResume}
            >
              プレイを再開する
            </button>
          ) : (
            <button
              className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: YELLOW, color: INK }}
              onClick={onBreak}
            >
              休憩にする
            </button>
          )}
          <button
            className="w-full rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={() => setSeatMoveOpen(true)}
            disabled={isBreak}
          >
            席を移動
          </button>
          <button
            className="w-full rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={() => setTransferOpen(true)}
            disabled={isBreak}
          >
            テーブル移動（レート変更）
          </button>
          <button
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: "#c62828", background: "transparent", color: "#c62828" }}
            onClick={() => setEndOpen(true)}
          >
            稼働を終了する
          </button>
        </div>

        {/* Event history */}
        <div
          className="rounded-[6px] border px-6 py-6"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>EVENT HISTORY</p>
          <div className="space-y-2">
            {events.map((e) => (
              <div
                key={e.id}
                className="rounded-[3px] border px-4 py-3 flex items-center justify-between"
                style={{ borderColor: BORDER + "30", background: "transparent" }}
              >
                <div className="flex items-center gap-3">
                  <span className="tabular-nums text-[12px] opacity-50 shrink-0">{formatJst(e.occurredAt)}</span>
                  <span className="text-[13px] font-bold">{labelOf(e.eventType)}</span>
                </div>
                <span className="text-[12px] opacity-60">
                  {e.rateLabel ? `${e.rateLabel} ／ 席#${e.seatNo ?? "-"}` : e.seatNo ? `席#${e.seatNo}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <SeatMoveModal
        open={seatMoveOpen}
        onClose={() => setSeatMoveOpen(false)}
        current={session.currentSeatNo ?? 1}
        onSubmit={(s) => {
          onSeatChange(s);
          setSeatMoveOpen(false);
        }}
      />
      <TransferModal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        roomId={session.roomId}
        currentTableId={session.currentTableId}
        onSubmit={(t, r, ra, s) => {
          onTransfer(t, r, ra, s);
          setTransferOpen(false);
        }}
      />
      <ConfirmModal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={() => {
          setEndOpen(false);
          onEnd();
        }}
        title="稼働を終了しますか？"
        description={`現時点でプレイ ${formatMinutes(playMinutes)} / 休憩 ${formatMinutes(breakMinutes)} です。終了すると再開できません。`}
        confirmLabel="終了する"
        confirmVariant="danger"
      />
    </div>
  );
}

function labelOf(t: SessionEventType) {
  switch (t) {
    case "start": return "開始";
    case "break": return "休憩";
    case "resume": return "復帰";
    case "seat_change": return "席移動";
    case "transfer": return "テーブル移動";
    case "end": return "終了";
    case "force_end": return "強制終了";
  }
}

function SeatMoveModal({
  open,
  onClose,
  current,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  current: number;
  onSubmit: (seat: number) => void;
}) {
  const [seat, setSeat] = useState(current);
  useEffect(() => setSeat(current), [current, open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="席を移動"
      footer={
        <>
          <button
            className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={onClose}
          >
            キャンセル
          </button>
          <button
            className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            onClick={() => onSubmit(seat)}
          >
            確定
          </button>
        </>
      }
    >
      <div className="mb-1">
        <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
          新しい席番号
        </label>
        <input
          type="number"
          min={1}
          max={10}
          className={inputCls}
          style={{ borderColor: BORDER, background: "transparent", color: INK }}
          value={seat}
          onChange={(e) => setSeat(Number(e.target.value))}
        />
      </div>
    </Modal>
  );
}

function TransferModal({
  open,
  onClose,
  roomId,
  currentTableId,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  roomId: string;
  currentTableId?: string;
  onSubmit: (tableId: string, rateLabel: string, rateAmount: number, seat: number) => void;
}) {
  const { state } = useMockStore();
  const tables = useMemo(() => getTablesInRoom(state, roomId), [state, roomId]);
  const [tableId, setTableId] = useState(currentTableId ?? tables[0]?.id ?? "");
  const [rateLabel, setRateLabel] = useState("2/5 NL");
  const [rateAmount, setRateAmount] = useState(500);
  const [seat, setSeat] = useState(1);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="テーブル移動"
      footer={
        <>
          <button
            className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={onClose}
          >
            キャンセル
          </button>
          <button
            className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            onClick={() => onSubmit(tableId, rateLabel, rateAmount, seat)}
          >
            確定
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
            移動先テーブル <span className="text-[#c62828]">*</span>
          </label>
          <select
            className={inputCls + " appearance-none"}
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            value={tableId}
            onChange={(e) => setTableId(e.target.value)}
          >
            {tables.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              レート名 <span className="text-[#c62828]">*</span>
            </label>
            <input
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={rateLabel}
              onChange={(e) => setRateLabel(e.target.value)}
            />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              基準額（最小単位） <span className="text-[#c62828]">*</span>
            </label>
            <input
              type="number"
              min={0}
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={rateAmount}
              onChange={(e) => setRateAmount(Number(e.target.value))}
            />
          </div>
        </div>
        <div>
          <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
            席番号 <span className="text-[#c62828]">*</span>
          </label>
          <input
            type="number"
            min={1}
            max={10}
            className={inputCls}
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            value={seat}
            onChange={(e) => setSeat(Number(e.target.value))}
          />
        </div>
      </div>
    </Modal>
  );
}
