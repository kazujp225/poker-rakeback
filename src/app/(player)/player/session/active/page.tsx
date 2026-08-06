"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  getActiveSessionWithDetails,
  pauseSession,
  resumeSession,
  changeSeat,
  endSession,
  requestSessionEndCorrection,
  getTablesForRoom,
  getRateOptionsForRoom,
} from "@/lib/actions/sessions";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { ActivePromotionProgress } from "@/components/player/active-promotion-progress";

type ActiveSession = NonNullable<Awaited<ReturnType<typeof getActiveSessionWithDetails>>>;
type Table = Awaited<ReturnType<typeof getTablesForRoom>>[number];
type RateOption = Awaited<ReturnType<typeof getRateOptionsForRoom>>[number];

function formatJst(d: Date | string) {
  if (!d) return "-";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "-";
  const jst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000);
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const min = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${mm}/${dd} ${hh}:${min}`;
}

function formatDuration(ms: number) {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatMinutes(m: number) {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return h > 0 ? `${h}時間${min}分` : `${min}分`;
}

function isoToLocalInput(iso: string | Date) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToIso(value: string) {
  return new Date(value).toISOString();
}

function labelOf(t: string) {
  switch (t) {
    case "start": return "開始";
    case "break": return "休憩";
    case "resume": return "復帰";
    case "seat_change": return "席移動";
    case "transfer": return "テーブル移動";
    case "end": return "終了";
    case "force_end": return "強制終了";
    case "end_request": return "開始・休憩・終了時刻修正依頼";
    case "seat_conflict_report": return "席の重複報告";
    default: return t;
  }
}

// プレイ時間計算（イベントログから）
function computePlayMs(events: ActiveSession["events"], now: number): { playMs: number; breakMs: number } {
  let playMs = 0;
  let breakMs = 0;
  let lastPlayStart: number | null = null;
  let lastBreakStart: number | null = null;

  for (const ev of events) {
    const t = new Date(ev.occurredAt).getTime();
    switch (ev.eventType) {
      case "start":
      case "resume":
        if (lastBreakStart) { breakMs += t - lastBreakStart; lastBreakStart = null; }
        lastPlayStart = t;
        break;
      case "break":
        if (lastPlayStart) { playMs += t - lastPlayStart; lastPlayStart = null; }
        lastBreakStart = t;
        break;
      case "end":
      case "force_end":
        if (lastPlayStart) { playMs += t - lastPlayStart; lastPlayStart = null; }
        if (lastBreakStart) { breakMs += t - lastBreakStart; lastBreakStart = null; }
        break;
    }
  }
  if (lastPlayStart) playMs += now - lastPlayStart;
  if (lastBreakStart) breakMs += now - lastBreakStart;
  return { playMs, breakMs };
}

export default function ActiveSessionPage() {
  const router = useRouter();
  const { data: sessionData, status } = useSession();
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [isActing, setIsActing] = useState(false);

  const [transferOpen, setTransferOpen] = useState(false);
  const [seatMoveOpen, setSeatMoveOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [endRequestOpen, setEndRequestOpen] = useState(false);
  const [requestedStartAt, setRequestedStartAt] = useState("");
  const [requestedEndAt, setRequestedEndAt] = useState("");
  const [requestedBreakMinutes, setRequestedBreakMinutes] = useState(0);
  const [endRequestReason, setEndRequestReason] = useState("");

  const playerId = sessionData?.user?.id ?? "";

  const fetchSession = useCallback(async () => {
    if (!playerId) return;
    const s = await getActiveSessionWithDetails(playerId);
    setSession(s as ActiveSession | null);
  }, [playerId]);

  useEffect(() => {
    if (status === "loading") return;
    setIsLoading(true);
    fetchSession().finally(() => setIsLoading(false));
  }, [status, fetchSession]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (status === "loading" || isLoading) {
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

  const isBreak = session.status === "on_break";
  const pendingEndRequest = session.events.find((event) => event.eventType === "end_request");
  const { playMs, breakMs } = computePlayMs(session.events, now);

  async function onBreak() {
    if (!session) return;
    setIsActing(true);
    const r = await pauseSession(session.id);
    if (r.success) { toast("休憩を開始しました", "info"); await fetchSession(); }
    else toast(r.error, "danger");
    setIsActing(false);
  }

  async function onResume() {
    if (!session) return;
    setIsActing(true);
    const r = await resumeSession(session.id);
    if (r.success) { toast("プレイを再開しました", "success"); await fetchSession(); }
    else toast(r.error, "danger");
    setIsActing(false);
  }

  async function onSeatChange(newSeat: number) {
    if (!session) return;
    setIsActing(true);
    const r = await changeSeat({ sessionId: session.id, tableId: session.currentTableId!, seatNo: newSeat });
    if (r.success) { toast("席を移動しました", "success"); await fetchSession(); }
    else toast(r.error, "danger");
    setIsActing(false);
    setSeatMoveOpen(false);
  }

  async function onTransfer(
    newTableId: string,
    newRateLabel: string,
    newRateAmount: number,
    newCurrencyCode: string,
    newSeat: number,
  ) {
    if (!session) return;
    setIsActing(true);
    const r = await changeSeat({
      sessionId: session.id,
      tableId: newTableId,
      seatNo: newSeat,
      rateLabel: newRateLabel,
      rateAmountMinor: newRateAmount,
      currencyCode: newCurrencyCode,
    });
    if (r.success) { toast("テーブル移動を記録しました", "success"); await fetchSession(); }
    else toast(r.error, "danger");
    setIsActing(false);
    setTransferOpen(false);
  }

  async function onEnd() {
    if (!session) return;
    setIsActing(true);
    const r = await endSession(session.id);
    if (r.success) {
      const pm = Math.floor(playMs / 60000);
      toast(`稼働を終了しました（${formatMinutes(pm)}）`, "success");
      router.push("/player/session");
    } else {
      toast(r.error, "danger");
    }
    setIsActing(false);
    setEndOpen(false);
  }

  function openEndRequest() {
    if (!session) return;
    setRequestedStartAt(isoToLocalInput(session.startedAt));
    setRequestedEndAt(isoToLocalInput(new Date(now)));
    setRequestedBreakMinutes(Math.floor(breakMs / 60_000));
    setEndRequestReason("");
    setEndRequestOpen(true);
  }

  async function onEndRequest() {
    if (!session || !requestedStartAt || !requestedEndAt) {
      toast("開始・終了時刻を入力してください", "warning");
      return;
    }
    setIsActing(true);
    const r = await requestSessionEndCorrection({
      sessionId: session.id,
      startedAt: localInputToIso(requestedStartAt),
      endedAt: localInputToIso(requestedEndAt),
      totalBreakMinutes: requestedBreakMinutes,
      reason: endRequestReason,
    });
    if (r.success) {
      toast("開始・休憩・終了時刻の修正を申請し、席を解放しました", "success");
      setEndRequestOpen(false);
      router.push("/player/session");
    } else {
      toast(r.error, "danger");
    }
    setIsActing(false);
  }

  return (
    <div
      className="min-h-screen px-4 py-10"
      style={{ background: isBreak ? "#1a1d24" : "#0B0E11", color: INK }}
    >
      <div className="max-w-3xl mx-auto">
        {/* Status + timer card */}
        <div
          className="rounded-[6px] border-2 px-6 py-8 mb-6"
          style={{
            borderColor: isBreak ? SURFACE_MUTED : INK,
            background: isBreak ? SURFACE_MUTED : "#1A1D24",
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
                    ? { background: DARK, color: SURFACE_MUTED }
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
            <div className="text-[56px] md:text-[72px] tabular-nums leading-none" style={headingEn}>
              {formatDuration(playMs)}
            </div>
            <p className="text-[13px] mt-3 opacity-50">
              休憩合計 {formatMinutes(Math.floor(breakMs / 60000))}
            </p>
          </div>

          {/* Room info */}
          <div className="text-center">
            <p className="text-[14px]">
              <strong>{session.room?.name}</strong> ／ {session.currentTable?.name} ／ {session.currentRateLabel}
            </p>
            <p className="text-[12px] mt-1 opacity-50">開始: {formatJst(session.startedAt)}</p>
          </div>
        </div>

        <ActivePromotionProgress
          playerId={playerId}
          currentPlayMinutes={Math.floor(playMs / 60_000)}
        />

        {/* Action buttons */}
        <div className="space-y-3 max-w-[520px] mx-auto mb-8">
          {isBreak ? (
            <button
              className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
              onClick={onResume}
              disabled={isActing}
            >
              プレイを再開する
            </button>
          ) : (
            <button
              className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}
              onClick={onBreak}
              disabled={isActing}
            >
              休憩にする
            </button>
          )}
          <button
            className="w-full rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={() => setSeatMoveOpen(true)}
            disabled={isBreak || isActing}
          >
            席を移動
          </button>
          <button
            className="w-full rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={() => setTransferOpen(true)}
            disabled={isBreak || isActing}
          >
            テーブル移動（レート変更）
          </button>
          <button
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: "#c62828", background: "transparent", color: "#c62828" }}
            onClick={() => setEndOpen(true)}
            disabled={isActing}
          >
            稼働を終了する
          </button>
          <button
            className="w-full rounded-full border px-6 py-3 text-[13px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: "transparent", color: INK }}
            onClick={openEndRequest}
            disabled={isActing || !!pendingEndRequest}
          >
            {pendingEndRequest ? "時刻修正を申請中" : "開始・休憩・終了時刻の修正"}
          </button>
        </div>

        {pendingEndRequest && (
          <div
            className="rounded-[6px] border px-5 py-4 mb-6"
            style={{ borderColor: `${PINK}66`, background: `${PINK}12` }}
          >
            <p className="text-[12px] font-bold" style={{ color: PINK }}>開始・休憩・終了時刻の修正を申請中</p>
            <p className="text-[12px] mt-1 opacity-70">
              希望終了時刻: {formatJst(pendingEndRequest.occurredAt)}
            </p>
            <p className="text-[11px] mt-1 opacity-50">店舗または管理者が内容を確認してログを修正します。</p>
          </div>
        )}

        {/* Event history */}
        <div
          className="rounded-[6px] border px-6 py-6"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>EVENT HISTORY</p>
          <div className="space-y-2">
            {session.events.map((e) => (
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
        onSubmit={onSeatChange}
      />
      <TransferModal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        roomId={session.roomId}
        currentTableId={session.currentTableId ?? undefined}
        currentRateLabel={session.currentRateLabel ?? undefined}
        currentRateAmount={session.currentRateAmountMinor ?? undefined}
        onSubmit={onTransfer}
      />
      <ConfirmModal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={onEnd}
        title="稼働を終了しますか？"
        description={`現時点でプレイ ${formatMinutes(Math.floor(playMs / 60000))} / 休憩 ${formatMinutes(Math.floor(breakMs / 60000))} です。終了すると再開できません。`}
        confirmLabel="終了する"
        confirmVariant="danger"
      />
      <Modal
        open={endRequestOpen}
        onClose={() => setEndRequestOpen(false)}
        title="開始・休憩・終了時刻の修正を申請"
        footer={
          <>
            <button
              className="rounded-full border px-5 py-2 text-[13px] font-bold"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setEndRequestOpen(false)}
            >
              キャンセル
            </button>
            <button
              className="rounded-full border px-5 py-2 text-[13px] font-bold disabled:opacity-50"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
              onClick={onEndRequest}
              disabled={isActing || !requestedStartAt || !requestedEndAt}
            >
              {isActing ? "申請中..." : "申請する"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              実際の開始時刻
            </label>
            <input
              type="datetime-local"
              value={requestedStartAt}
              max={requestedEndAt || isoToLocalInput(new Date(now))}
              onChange={(e) => setRequestedStartAt(e.target.value)}
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              実際の休憩時間（合計・分）
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={requestedBreakMinutes}
              onChange={(e) => setRequestedBreakMinutes(Math.max(0, Number(e.target.value) || 0))}
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              実際の終了時刻
            </label>
            <input
              type="datetime-local"
              value={requestedEndAt}
              min={requestedStartAt}
              max={isoToLocalInput(new Date(now))}
              onChange={(e) => setRequestedEndAt(e.target.value)}
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            />
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              申請理由（任意）
            </label>
            <textarea
              value={endRequestReason}
              onChange={(e) => setEndRequestReason(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="時刻を修正する理由や、終了ボタンを押し忘れた理由など"
              className={inputCls}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
            />
          </div>
          <p className="text-[11px] opacity-55">
            申請するとこの稼働は仮終了し、席がすぐに解放されます。開始・休憩・終了時刻とポイントは管理者の確認後に確定します。
          </p>
        </div>
      </Modal>
    </div>
  );
}

// ---- Sub components ----

function SeatMoveModal({
  open, onClose, current, onSubmit,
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
  currentRateLabel,
  currentRateAmount,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  roomId: string;
  currentTableId?: string;
  currentRateLabel?: string;
  currentRateAmount?: number;
  onSubmit: (
    tableId: string,
    rateLabel: string,
    rateAmount: number,
    currencyCode: string,
    seat: number,
  ) => void;
}) {
  const [tables, setTables] = useState<Table[]>([]);
  const [rateOptions, setRateOptions] = useState<RateOption[]>([]);
  const [tableId, setTableId] = useState(currentTableId ?? "");
  const [rateOptionId, setRateOptionId] = useState("");
  const [seat, setSeat] = useState(1);

  useEffect(() => {
    if (!open) return;
    Promise.all([
      getTablesForRoom(roomId),
      getRateOptionsForRoom(roomId),
    ]).then(([nextTables, nextRateOptions]) => {
      setTables(nextTables);
      setRateOptions(nextRateOptions);
      setTableId(currentTableId ?? nextTables[0]?.id ?? "");
      const currentRate = nextRateOptions.find(
        (rate) =>
          rate.label === currentRateLabel &&
          rate.amountMinor === currentRateAmount,
      );
      setRateOptionId(currentRate?.id ?? nextRateOptions[0]?.id ?? "");
    });
  }, [
    open,
    roomId,
    currentTableId,
    currentRateLabel,
    currentRateAmount,
  ]);

  const selectedRate = rateOptions.find((rate) => rate.id === rateOptionId);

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
            disabled={!tableId || !selectedRate || seat < 1}
            onClick={() => {
              if (!selectedRate) return;
              onSubmit(
                tableId,
                selectedRate.label,
                selectedRate.amountMinor,
                selectedRate.currencyCode,
                seat,
              );
            }}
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
            <select
              className={inputCls + " appearance-none"}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={rateOptionId}
              onChange={(e) => setRateOptionId(e.target.value)}
            >
              <option value="">選択してください</option>
              {rateOptions.map((rate) => (
                <option key={rate.id} value={rate.id}>{rate.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              基準額（最小単位） <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={rateOptionId}
              onChange={(e) => setRateOptionId(e.target.value)}
            >
              <option value="">選択してください</option>
              {rateOptions.map((rate) => (
                <option key={rate.id} value={rate.id}>
                  {rate.amountMinor}
                </option>
              ))}
            </select>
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
