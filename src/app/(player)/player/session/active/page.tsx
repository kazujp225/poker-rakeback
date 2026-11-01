"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  getActiveSessionWithDetails,
  pauseSession,
  resumeSession,
  requestSessionBuyin,
  changeSeat,
  endSession,
  getTablesForRoom,
  getPlayerOccupiedSeats,
  reportSeatConflict,
} from "@/lib/actions/sessions";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER, inputCls, TEXT_SECONDARY, ACCENT } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { normalizeNumberInput } from "@/components/ui/input";
import { ActivePromotionProgress } from "@/components/player/active-promotion-progress";
import { formatStoreDateTime } from "@/lib/time/store-time";
import { useI18n } from "@/lib/i18n";
import { scheduledEnd } from "@/lib/sessions/scheduled-end";

type ActiveSession = NonNullable<Awaited<ReturnType<typeof getActiveSessionWithDetails>>>;
type Table = Awaited<ReturnType<typeof getTablesForRoom>>[number];
type RateOption = Table["rateOptions"][number];
type OccupiedSeat = Awaited<ReturnType<typeof getPlayerOccupiedSeats>>[number];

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


function labelOf(t: string) {
  switch (t) {
    case "start": return "開始";
    case "scheduled_end": return "自動終了予定";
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

// バイインの数の選択肢。サーバー側の上限（1〜4）と揃える。
const BUYIN_COUNTS = [
  { count: 1, label: "シングル" },
  { count: 2, label: "2倍" },
  { count: 3, label: "3倍" },
  { count: 4, label: "4倍" },
];

export default function ActiveSessionPage() {
  const { t } = useI18n();
  const router = useRouter();
  const { data: sessionData, status } = useSession();
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [readError, setReadError] = useState(false);
  const [loadedPlayerId, setLoadedPlayerId] = useState<string | null>(null);
  const readSequence = useRef(0);
  const ownerGeneration = useRef(0);
  const [now, setNow] = useState(Date.now());
  const [isActing, setIsActing] = useState(false);

  const [transferOpen, setTransferOpen] = useState(false);
  // 変更できなかった理由は、閉じてしまう通知ではなく変更画面の中に出し続ける。
  const [transferError, setTransferError] = useState<string | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [buyinOpen, setBuyinOpen] = useState(false);
  const [buyinCount, setBuyinCount] = useState(1);

  const playerId = status === "authenticated" && sessionData?.user?.role === "player" ? sessionData.user.id : "";

  const fetchSession = useCallback(async () => {
    if (!playerId) return;
    const sequence = ++readSequence.current;
    setIsLoading(true);
    setReadError(false);
    try {
      const current = await getActiveSessionWithDetails(playerId);
      if (sequence === readSequence.current) setSession(current);
    } catch {
      if (sequence === readSequence.current) {
        setSession(null);
        setReadError(true);
      }
    } finally {
      if (sequence === readSequence.current) {
        setLoadedPlayerId(playerId);
        setIsLoading(false);
      }
    }
  }, [playerId]);

  useEffect(() => {
    setIsActing(false);
    void fetchSession();
    return () => { readSequence.current = readSequence.current + 1; ownerGeneration.current = ownerGeneration.current + 1; };
  }, [fetchSession]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const autoEndAt = session ? scheduledEnd(session.events) : null;
  const autoEndMs = autoEndAt?.getTime() ?? null;
  useEffect(() => {
    if (autoEndMs === null) return;
    // The server owns completion. Poll after the deadline, including after tab sleep.
    const timer = setInterval(() => {
      if (Date.now() >= autoEndMs) void fetchSession();
    }, 15_000);
    return () => clearInterval(timer);
  }, [autoEndMs, fetchSession]);

  if (status === "loading" || (playerId && (isLoading || loadedPlayerId !== playerId))) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${ACCENT} transparent transparent transparent` }} />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "var(--canvas)", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          プレイヤーとしてログインしてください。
        </div>
      </div>
    );
  }

  if (readError) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
        <div role="alert" className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER }}>
          <p>稼働情報を読み込めませんでした。</p>
          <p className="mt-2 text-sm" style={{ color: TEXT_SECONDARY }}>再試行して現在の状態を確認してください。</p>
          <button type="button" onClick={() => void fetchSession()}
            className="mt-4 rounded-full border-2 px-6 py-3 text-[14px] font-bold"
            style={{ borderColor: BORDER, background: ACCENT, color: DARK }}>
            再試行
          </button>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          <p className="mb-4">アクティブなセッションがありません。</p>
          <Link href="/player/session/start">
            <button
              className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
            >
              稼働を開始する
            </button>
          </Link>
        </div>
      </div>
    );
  }

  // 時刻は店舗の国のタイムゾーンで表示する（日本時間・端末の時刻ではない）。
  const storeTimezone = session.room?.country?.timezone;
  const isBreak = session.status === "on_break";
  const pendingEndRequest = session.events.find((event) => event.eventType === "end_request");
  const { playMs, breakMs } = computePlayMs(session.events, autoEndMs === null ? now : Math.min(now, autoEndMs));

  async function runAction(
    action: () => Promise<{ success: boolean; error?: string }>,
    message: string,
    onSuccess?: () => void,
  ) {
    if (isActing) return;
    const generation = ownerGeneration.current;
    setIsActing(true);
    try {
      const result = await action();
      if (generation !== ownerGeneration.current) return;
      if (result.success) {
        toast(message, "success");
        if (onSuccess) onSuccess();
        else await fetchSession();
      } else {
        toast(result.error ?? "操作に失敗しました", "danger");
        await fetchSession();
      }
    } catch {
      if (generation !== ownerGeneration.current) return;
      // A lost response can follow a committed mutation. Read the actual state
      // before allowing another action instead of assuming the mutation failed.
      toast("操作結果を確認できませんでした。現在の稼働状況を再取得します。", "danger");
      await fetchSession();
    } finally {
      if (generation === ownerGeneration.current) setIsActing(false);
    }
  }

  async function onBreak() {
    if (!session) return;
    await runAction(() => pauseSession(session.id), "休憩を開始しました");
  }

  async function onResume() {
    if (!session) return;
    await runAction(() => resumeSession(session.id), "プレイを再開しました");
  }

  async function onTransfer(
    newTableId: string,
    newRateLabel: string,
    newRateAmount: number,
    newCurrencyCode: string,
    newSeat: number,
  ) {
    if (!session || isActing) return;
    const generation = ownerGeneration.current;
    setIsActing(true);
    setTransferError(null);
    try {
      const result = await changeSeat({
        sessionId: session.id,
        tableId: newTableId,
        seatNo: newSeat,
        rateLabel: newRateLabel,
        rateAmountMinor: newRateAmount,
        currencyCode: newCurrencyCode,
      });
      if (generation !== ownerGeneration.current) return;
      if (result.success) {
        setTransferOpen(false);
        toast("テーブル・レート・席の変更を記録しました", "success");
        await fetchSession();
      } else {
        // 失敗した変更は何も書き込まれていないので、入力を残したまま理由を見せる。
        setTransferError(result.error ?? "変更できませんでした。もう一度お試しください");
      }
    } catch {
      if (generation !== ownerGeneration.current) return;
      // 応答を失っても変更は保存済みの場合がある。実際の状態を読み直してから案内する。
      setTransferError("変更の結果を確認できませんでした。稼働画面の表示を確認し、変わっていなければもう一度お試しください");
      await fetchSession();
    } finally {
      if (generation === ownerGeneration.current) setIsActing(false);
    }
  }

  async function onEnd() {
    if (!session) return;
    await runAction(
      () => endSession(session.id),
      `稼働を終了しました（${formatMinutes(Math.floor(playMs / 60000))}）`,
      () => router.push("/player/session"),
    );
    setEndOpen(false);
  }

  return (
    <div
      className="mx-auto min-h-screen max-w-3xl px-4 py-10"
      style={{ background: isBreak ? "var(--surface-3)" : "var(--canvas)", color: INK }}
    >
      <div className="max-w-3xl mx-auto">
        {/* Status + timer card */}
        <div
          className="rounded-[6px] border-2 px-6 py-8 mb-6"
          style={{
            borderColor: isBreak ? SURFACE_MUTED : INK,
            background: isBreak ? SURFACE_MUTED : "var(--surface-3)",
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
                    ? { background: "var(--surface-1)", color: TEXT_SECONDARY }
                    : { background: ACCENT, color: DARK }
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
            {/* opacity で薄めるとコントラスト比が 4.5 を割るため、ink トークンで落とす。 */}
            <p className="text-[13px] mt-3 text-[color:var(--ink-3)]">
              休憩合計 {formatMinutes(Math.floor(breakMs / 60000))}
            </p>
          </div>

          {/* Room info */}
          <div className="text-center">
            {autoEndAt && <div className="mb-4 rounded border p-3" style={{ borderColor: BORDER }}>
              <p className="text-[12px] font-bold">自動終了予定（店舗の現地時刻）</p>
              <p className="mt-1 text-[18px] font-bold tabular-nums">{autoEndAt.toLocaleString("ja-JP", {
                timeZone: session.room?.country?.timezone ?? "Asia/Tokyo", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
              })}</p>
              <p className="mt-1 text-[12px]">{now >= autoEndAt.getTime() ? "終了処理を確認しています" : `終了まで ${formatDuration(autoEndAt.getTime() - now)}`}</p>
            </div>}
            <p className="text-[14px]">
              <strong>{session.room?.name}</strong> ／ {session.currentTable?.name} ／ {session.currentRateLabel}
            </p>
            <p className="text-[12px] mt-1 text-[color:var(--ink-3)]">開始: {formatStoreDateTime(session.startedAt, storeTimezone)}</p>
          </div>
        </div>

        <ActivePromotionProgress
          playerId={playerId}
          currentPlayMinutes={Math.floor(playMs / 60_000)}
        />

        {/* Action buttons */}
        <div className="space-y-3 max-w-[520px] mx-auto mb-8">
          {/* バイインで付与する特典（時限式キャッシュ）の稼働だけに出す。稼働時間で付与する特典では不要。 */}
          {session.buyinEnabled && (
            <button
              type="button"
              className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}
              disabled={isActing || !["active", "on_break"].includes(session.status)}
              onClick={() => {
                setBuyinCount(1);
                setBuyinOpen(true);
              }}
            >
              新しいバイイン
            </button>
          )}
          {isBreak ? (
            <button
              className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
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
            type="button"
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}
            onClick={() => { setTransferError(null); setTransferOpen(true); }}
            disabled={isActing}
          >
            テーブル・レート・席を変更する
          </button>
          <button
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: "#c62828", background: "transparent", color: "#c62828" }}
            onClick={() => setEndOpen(true)}
            disabled={isActing}
          >
            稼働を終了する
          </button>
        </div>

        {pendingEndRequest && (
          <div
            className="rounded-[6px] border px-5 py-4 mb-6"
            style={{ borderColor: `color-mix(in srgb, var(--accent) 40%, transparent)`, background: `color-mix(in srgb, var(--accent) 7%, transparent)` }}
          >
            <p className="text-[12px] font-bold" style={{ color: PINK }}>開始・休憩・終了時刻の修正を申請中</p>
            <p className="text-[12px] mt-1 opacity-70">
              希望終了時刻: {formatStoreDateTime(pendingEndRequest.occurredAt, storeTimezone)}
            </p>
            <p className="text-[11px] mt-1 text-[color:var(--ink-3)]">過去に受け付けた申請を店舗または管理者が確認中です。</p>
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
                  <span className="tabular-nums text-[12px] text-[color:var(--ink-3)] shrink-0">{formatStoreDateTime(e.occurredAt, storeTimezone)}</span>
                  <span className="text-[13px] font-bold">{labelOf(e.eventType)}</span>
                </div>
                <span className="text-[12px] text-[color:var(--ink-3)]">
                  {e.rateLabel ? `${e.rateLabel} ／ ${t("seat")}#${e.seatNo ?? "-"}` : e.seatNo ? `${t("seat")}#${e.seatNo}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <TransferModal
        open={transferOpen}
        onClose={() => { if (!isActing) { setTransferOpen(false); setTransferError(null); } }}
        roomId={session.roomId}
        sessionId={session.id}
        submitting={isActing}
        error={transferError}
        onEdit={() => setTransferError(null)}
        currentTableId={session.currentTableId ?? undefined}
        currentRateLabel={session.currentRateLabel ?? undefined}
        currentRateAmount={session.currentRateAmountMinor ?? undefined}
        currentSeat={session.currentSeatNo ?? undefined}
        onSubmit={onTransfer}
      />

      <Modal
        open={buyinOpen}
        onClose={() => setBuyinOpen(false)}
        title="新しいバイイン"
        footer={
          <>
            <button
              className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setBuyinOpen(false)}
            >
              キャンセル
            </button>
            <button
              className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
              disabled={isActing}
              onClick={() => {
                setBuyinOpen(false);
                void runAction(
                  () => requestSessionBuyin(session.id, buyinCount),
                  "バイインを申請しました。管理者の承認をお待ちください",
                );
              }}
            >
              申請する
            </button>
          </>
        }
      >
        <p className="mb-3 text-[12px] leading-5 opacity-80">バイインの数を選んでください。</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="バイインの数">
          {BUYIN_COUNTS.map((option) => (
            <button
              key={option.count}
              type="button"
              role="radio"
              aria-checked={buyinCount === option.count}
              className="rounded-[6px] border-2 px-4 py-4 text-[15px] font-bold transition-opacity hover:opacity-80"
              style={buyinCount === option.count
                ? { borderColor: ACCENT, background: ACCENT, color: DARK }
                : { borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setBuyinCount(option.count)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </Modal>

      <ConfirmModal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={onEnd}
        title="稼働を終了しますか？"
        description={`現時点でプレイ ${formatMinutes(Math.floor(playMs / 60000))} / 休憩 ${formatMinutes(Math.floor(breakMs / 60000))} です。終了すると再開できません。`}
        confirmLabel="終了する"
        confirmVariant="danger"
      />
    </div>
  );
}

// ---- Sub components ----

function TransferModal({
  open,
  onClose,
  roomId,
  sessionId,
  submitting,
  error,
  onEdit,
  currentTableId,
  currentRateLabel,
  currentRateAmount,
  currentSeat,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  roomId: string;
  sessionId: string;
  submitting: boolean;
  error: string | null;
  onEdit: () => void;
  currentTableId?: string;
  currentRateLabel?: string;
  currentRateAmount?: number;
  currentSeat?: number;
  onSubmit: (
    tableId: string,
    rateLabel: string,
    rateAmount: number,
    currencyCode: string,
    seat: number,
  ) => void;
}) {
  const [tables, setTables] = useState<Table[]>([]);
  const [occupiedSeats, setOccupiedSeats] = useState<OccupiedSeat[]>([]);
  const [reporting, setReporting] = useState(false);
  const [tableId, setTableId] = useState(currentTableId ?? "");
  const [rateOptionId, setRateOptionId] = useState("");
  const [seat, setSeat] = useState(currentSeat ?? 1);
  const [loadError, setLoadError] = useState(false);

  // 選べるレートは、そのテーブルに割り当て済みのものだけ（サーバー側でも同じ条件で確認する）。
  const ratesOf = (table: Table | undefined): RateOption[] => {
    if (!table) return [];
    const assigned = table.rateOptions.filter((rate) => rate.status === "active");
    if (assigned.length > 0) return assigned;
    return table.rateOption?.status === "active" ? [table.rateOption] : [];
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadError(false);
    Promise.all([getTablesForRoom(roomId), getPlayerOccupiedSeats(roomId)])
      .then(([nextTables, nextOccupied]) => {
        if (cancelled) return;
        setTables(nextTables);
        setOccupiedSeats(nextOccupied);
        const table = nextTables.find((item) => item.id === currentTableId) ?? nextTables[0];
        setTableId(table?.id ?? "");
        const rates = ratesOf(table);
        const currentRate = rates.find(
          (rate) => rate.label === currentRateLabel && rate.amountMinor === currentRateAmount,
        );
        setRateOptionId(currentRate?.id ?? (rates.length === 1 ? rates[0].id : ""));
        setSeat(currentSeat ?? 1);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, roomId, currentTableId, currentRateLabel, currentRateAmount, currentSeat]);

  const selectedTable = tables.find((table) => table.id === tableId);
  const rates = ratesOf(selectedTable);
  const selectedRate = rates.find((rate) => rate.id === rateOptionId);
  const seatCount = selectedTable?.seatCount ?? 10;
  // 移動先の席を別の稼働が使っている（終了の押し忘れなど）と変更できない。押す前に分かるようにする。
  const occupiedBy = occupiedSeats.find(
    (item) => item.tableId === tableId && item.seatNo === seat && item.sessionId !== sessionId && !item.isOwnSession,
  );
  const takenSeats = occupiedSeats
    .filter((item) => item.tableId === tableId && item.sessionId !== sessionId && !item.isOwnSession)
    .map((item) => item.seatNo)
    .sort((a, b) => a - b);
  const canSubmit = Boolean(selectedTable && selectedRate && seat >= 1 && seat <= seatCount && !occupiedBy && !submitting);

  async function onReport() {
    if (!occupiedBy || reporting) return;
    setReporting(true);
    try {
      const result = await reportSeatConflict({ sessionId: occupiedBy.sessionId, tableId: occupiedBy.tableId, seatNo: occupiedBy.seatNo });
      if (result.success) {
        toast("店舗へ終了押し忘れを報告しました", "success");
        setOccupiedSeats((items) => items.map((item) => item.sessionId === occupiedBy.sessionId ? { ...item, conflictReported: true } : item));
      } else {
        toast(result.error ?? "押し忘れ報告に失敗しました", "danger");
      }
    } catch {
      toast("押し忘れ報告に失敗しました。もう一度お試しください", "danger");
    } finally {
      setReporting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="テーブル・レート・席を変更"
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
            className="rounded-full border px-5 py-2 text-[13px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
            disabled={!canSubmit}
            onClick={() => {
              if (!selectedRate) return;
              onSubmit(tableId, selectedRate.label, selectedRate.amountMinor, selectedRate.currencyCode, seat);
            }}
          >
            {submitting ? "変更中..." : "確定"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <p role="alert" className="rounded-[6px] border px-3 py-2 text-[13px] font-bold text-[color:var(--tone-danger-ink)]" style={{ borderColor: "var(--tone-danger-ink)" }}>
            {error}
          </p>
        )}
        {loadError && (
          <p role="alert" className="text-[12px] font-bold text-[color:var(--tone-danger-ink)]">
            テーブルを読み込めませんでした。閉じてもう一度開いてください。
          </p>
        )}
        <div>
          <label htmlFor="transfer-table" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
            テーブル <span className="text-[#c62828]">*</span>
          </label>
          <select
            id="transfer-table"
            className={inputCls + " appearance-none"}
            value={tableId}
            onChange={(e) => {
              const next = tables.find((table) => table.id === e.target.value);
              const nextRates = ratesOf(next);
              onEdit();
              setTableId(e.target.value);
              // 移動先にも今のレートがあれば引き継ぎ、無ければ選び直してもらう。
              const same = nextRates.find((rate) => rate.label === selectedRate?.label && rate.amountMinor === selectedRate?.amountMinor);
              setRateOptionId(same?.id ?? (nextRates.length === 1 ? nextRates[0].id : ""));
            }}
          >
            {tables.map((table) => (
              <option key={table.id} value={table.id}>{table.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="transfer-rate" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
            レート <span className="text-[#c62828]">*</span>
          </label>
          <select
            id="transfer-rate"
            className={inputCls + " appearance-none"}
            value={rateOptionId}
            onChange={(e) => { onEdit(); setRateOptionId(e.target.value); }}
          >
            <option value="">レートを選択してください</option>
            {rates.map((rate) => (
              <option key={rate.id} value={rate.id}>{rate.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="transfer-seat" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
            席番号（1〜{seatCount}） <span className="text-[#c62828]">*</span>
          </label>
          <input
            id="transfer-seat"
            type="number"
            min={1}
            max={seatCount}
            className={inputCls}
            value={seat}
            onChange={(e) => {
              normalizeNumberInput(e.currentTarget);
              onEdit();
              setSeat(Number(e.target.value));
            }}
          />
          {takenSeats.length > 0 && (
            <p className="mt-2 text-[12px] text-[color:var(--ink-3)]">{`使用中の席: ${takenSeats.map((no) => `#${no}`).join("、")}`}</p>
          )}
          {occupiedBy && (
            <div role="alert" className="mt-2 rounded-[6px] border px-3 py-2 text-[12px]" style={{ borderColor: "var(--tone-warning-ink)" }}>
              <p className="font-bold text-[color:var(--tone-warning-ink)]">{`席 #${seat} は別のプレイヤーの稼働中になっています。`}</p>
              <p className="mt-1 text-[color:var(--ink-2)]">実際に空いている場合は、前のプレイヤーが終了を押し忘れています。店舗へ報告すると、スタッフが確認して席を解放します。解放後にもう一度変更してください。</p>
              <button
                type="button"
                className="mt-2 rounded-full border px-4 py-2 text-[12px] font-bold disabled:opacity-50"
                style={{ borderColor: BORDER, color: INK }}
                disabled={reporting || occupiedBy.conflictReported}
                onClick={() => void onReport()}
              >
                {occupiedBy.conflictReported ? "店舗へ報告済み" : reporting ? "報告中..." : "終了押し忘れを店舗へ報告"}
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
