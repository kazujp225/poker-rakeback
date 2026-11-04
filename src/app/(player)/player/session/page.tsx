"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  getActiveSession,
  getPlayerSessionHistory,
  requestSessionCorrection,
} from "@/lib/actions/sessions";
import { INK, PINK, BORDER, DARK, ACCENT, inputCls } from "@/lib/theme";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { LineContactCta } from "@/components/line-contact-cta";
import { formatStoreDateTime, toStoreDateTimeInput } from "@/lib/time/store-time";
import { FALLBACK_TIMEZONE } from "@/lib/time/zoned-date";
import { parseStoreEndTime } from "@/lib/sessions/scheduled-end";
import { useI18n } from "@/lib/i18n";

type ActiveSession = Awaited<ReturnType<typeof getActiveSession>>;
type SessionHistory = Awaited<ReturnType<typeof getPlayerSessionHistory>>;

function formatMinutes(m: number) {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return h > 0 ? `${h}時間${min}分` : `${min}分`;
}


export default function SessionIndexPage() {
  const { t } = useI18n();
  const { data: sessionData, status } = useSession();
  const playerId = sessionData?.user?.role === "player" ? sessionData.user.id : "";
  const [active, setActive] = useState<ActiveSession>(null);
  const [history, setHistory] = useState<SessionHistory>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeError, setActiveError] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [loadedPlayerId, setLoadedPlayerId] = useState("");
  const [retry, setRetry] = useState(0);
  const [correctionTarget, setCorrectionTarget] = useState<SessionHistory[number] | null>(null);
  const [requestedStartAt, setRequestedStartAt] = useState("");
  const [requestedEndAt, setRequestedEndAt] = useState("");
  const [requestedBreakMinutes, setRequestedBreakMinutes] = useState(0);
  const [correctionReason, setCorrectionReason] = useState("");
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);

  function openCorrectionRequest(session: SessionHistory[number]) {
    setCorrectionTarget(session);
    const timezone = session.room?.country?.timezone;
    setRequestedStartAt(toStoreDateTimeInput(session.startedAt, timezone));
    setRequestedEndAt(toStoreDateTimeInput(session.endedAt ?? new Date(), timezone));
    setRequestedBreakMinutes(session.totalBreakMinutes ?? 0);
    setCorrectionReason("");
  }

  async function submitCorrectionRequest() {
    if (!correctionTarget || !requestedStartAt || !requestedEndAt) return;
    // 入力欄の時刻は、その稼働の店舗の国の時刻として読む。
    const timezone = correctionTarget.room?.country?.timezone || FALLBACK_TIMEZONE;
    const startedAt = parseStoreEndTime(requestedStartAt, timezone);
    const endedAt = parseStoreEndTime(requestedEndAt, timezone);
    if (!startedAt || !endedAt) {
      toast("開始時刻と終了時刻を確認してください", "danger");
      return;
    }
    setIsSubmittingCorrection(true);
    try {
      const result = await requestSessionCorrection({
        sessionId: correctionTarget.id,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        totalBreakMinutes: requestedBreakMinutes,
        reason: correctionReason,
      });
      if (!result.success) {
        toast(result.error ?? "修正申請に失敗しました", "danger");
        return;
      }
      setCorrectionTarget(null);
      toast("稼働時間の修正を申請しました", "success");
      setHistory(await getPlayerSessionHistory(playerId, 20));
    } catch {
      toast("修正申請に失敗しました。通信環境を確認してもう一度お試しください", "danger");
    } finally {
      setIsSubmittingCorrection(false);
    }
  }

  useEffect(() => {
    if (status !== "authenticated" || !playerId) return;
    let mounted = true;
    (async () => {
      setIsLoading(true);
      const [a, h] = await Promise.allSettled([
        getActiveSession(playerId),
        getPlayerSessionHistory(playerId, 20),
      ]);
      if (mounted) {
        setActive(a.status === "fulfilled" ? a.value : null);
        setHistory(h.status === "fulfilled" ? h.value : []);
        setActiveError(a.status === "rejected");
        setHistoryError(h.status === "rejected");
        setLoadedPlayerId(playerId);
        setIsLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [playerId, status, retry]);

  if (isLoading || status !== "authenticated" || !playerId || loadedPlayerId !== playerId) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${ACCENT} transparent transparent transparent` }} />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 px-4 py-7 max-w-5xl mx-auto sm:px-6 lg:py-10" style={{ background: "var(--canvas)", color: INK }}>
      {/* Header */}
      <header className="mb-7">
        <p className="mb-2 text-[11px] font-bold tracking-[0.18em]" style={{ color: PINK }}>SESSION</p>
        <h1 className="text-[30px] font-black leading-tight sm:text-[36px]">稼働管理</h1>
        <p className="mt-3 text-[14px] leading-6 text-[color:var(--ink-3)]">現在の稼働を確認し、開始・再開や履歴の確認ができます。</p>
      </header>

      {/* Active session card */}
      {activeError ? (
        <Alert tone="danger" className="mb-6">
          <p>現在の稼働状況を取得できませんでした。</p>
          <Button type="button" className="mt-3" onClick={() => setRetry(value => value + 1)}>再試行</Button>
        </Alert>
      ) : active ? (
        <section className="mb-8 overflow-hidden rounded-2xl border" style={{ borderColor: "rgba(250,204,21,0.4)", background: "var(--surface-1)" }} aria-label="現在の稼働">
          <div className="flex flex-col gap-6 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <span className="rounded-full px-3 py-1 text-[12px] font-black" style={{ background: ACCENT, color: DARK }}>{active.status === "active" ? "稼働中" : "休憩中"}</span>
                <span className="text-[12px] text-[color:var(--ink-3)]">現在のセッション</span>
              </div>
              <h2 className="text-[24px] font-bold leading-snug">{active.room?.name}</h2>
              <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-[13px]">
                <div><dt className="text-[color:var(--ink-3)]">開始日時</dt><dd className="mt-1 font-bold tabular-nums">{formatStoreDateTime(active.startedAt, active.room?.country?.timezone)}</dd></div>
                <div><dt className="text-[color:var(--ink-3)]">レート</dt><dd className="mt-1 font-bold">{active.currentRateLabel || "-"}</dd></div>
                <div><dt className="text-[color:var(--ink-3)]">テーブル</dt><dd className="mt-1 font-bold">{active.currentTable?.name ?? "-"}</dd></div>
                <div><dt className="text-[color:var(--ink-3)]">{t("seat")}</dt><dd className="mt-1 font-bold">#{active.currentSeatNo}</dd></div>
              </dl>
            </div>
            <Link href="/player/session/active" className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl px-7 py-3 text-[14px] font-black hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4" style={{ background: ACCENT, color: DARK }}>現在の稼働を開く →</Link>
          </div>
        </section>
      ) : (
        <section className="mb-8 flex flex-col gap-5 rounded-2xl border p-5 sm:p-6 md:flex-row md:items-center md:justify-between" style={{ borderColor: BORDER, background: "var(--surface-1)" }} aria-label="稼働の開始">
          <div>
            <p className="mb-2 text-[12px] font-bold text-[color:var(--ink-3)]">現在の状況</p>
            <h2 className="text-[21px] font-bold">現在、稼働していません</h2>
            <p className="mt-2 text-[13px] leading-6 text-[color:var(--ink-3)]">承認済みの特典・店舗を選んで稼働を開始できます。</p>
          </div>
          <Link href="/player/session/start" className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl px-7 py-3 text-[14px] font-black hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4" style={{ background: ACCENT, color: DARK }}>＋ 新しい稼働を開始</Link>
        </section>
      )}

      {/* History */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-[22px] font-bold">稼働履歴</h2><p className="mt-1 text-[13px] text-[color:var(--ink-3)]">時間に誤りがある場合は、履歴から修正を申請できます。</p></div>
        <span className="text-[12px] text-[color:var(--ink-3)]">直近{history.length}件・店舗の現地時刻</span>
      </div>

      {historyError ? (
        <Alert tone="danger">
          <p>稼働履歴を取得できませんでした。</p>
          <Button type="button" className="mt-3" onClick={() => setRetry(value => value + 1)}>再試行</Button>
        </Alert>
      ) : history.length === 0 ? (
        <div
          className="rounded-[6px] border px-6 py-8 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[14px] opacity-70">まだ稼働履歴がありません</p>
        </div>
      ) : (
        <div className="space-y-4">
          {history.map((s) => (
            <div
              key={s.id}
              className="rounded-xl border px-5 py-5 sm:px-6"
              style={{ borderColor: BORDER, background: "var(--surface-1)" }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[13px] font-medium text-[color:var(--ink-3)] tabular-nums">{formatStoreDateTime(s.startedAt, s.room?.country?.timezone)}</span>
                {s.status === "completed" ? (
                  <span
                    className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
                    style={{ background: "#e6f9ec", color: "#00772f" }}
                  >
                    完了
                  </span>
                ) : (
                  <span
                    className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
                    style={{ background: "#fce4ec", color: "#c62828" }}
                  >
                    強制終了
                  </span>
                )}
              </div>
              <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0"><h3 className="text-[18px] font-bold leading-6">{s.room?.name}</h3><p className="mt-2 text-[13px] text-[color:var(--ink-3)]">レート {s.currentRateLabel ?? "-"} / テーブル {s.currentTable?.name ?? "-"} / 席 {s.currentSeatNo ?? "-"}</p></div>
                <dl className="flex shrink-0 gap-6 rounded-lg bg-[color:var(--surface-2)] px-4 py-3 sm:min-w-[260px]">
                  <div><dt className="text-[11px] text-[color:var(--ink-3)]">稼働時間</dt><dd className="mt-1 text-[20px] font-black tabular-nums">{formatMinutes(s.totalPlayMinutes ?? 0)}</dd></div>
                  <div><dt className="text-[11px] text-[color:var(--ink-3)]">休憩時間</dt><dd className="mt-1 text-[15px] font-bold tabular-nums">{formatMinutes(s.totalBreakMinutes ?? 0)}</dd></div>
                </dl>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: BORDER }}>
                <div className="text-[12px] tabular-nums" style={{ color: INK, opacity: 0.7 }}>
                  開始 {formatStoreDateTime(s.startedAt, s.room?.country?.timezone)} ／ 終了 {formatStoreDateTime(s.endedAt, s.room?.country?.timezone)}
                </div>
                {!s.events[0] && (
                  <button
                    type="button"
                    onClick={() => openCorrectionRequest(s)}
                    className="inline-flex min-h-11 items-center rounded-lg border px-4 text-[13px] font-bold"
                    style={{ borderColor: "rgba(250, 204, 21, 0.4)", color: "#FACC15", background: "rgba(250, 204, 21, 0.08)" }}
                  >
                    稼働時間の修正を申請する
                  </button>
                )}
              </div>

              {s.events[0] && (
                <div
                  className="mt-4 rounded-[4px] border px-4 py-3"
                  style={{ borderColor: "#D97706", background: "rgba(217,119,6,0.10)" }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-black" style={{ color: "#F59E0B" }}>
                        開始・休憩・終了時刻の修正を申請中
                      </p>
                      <p className="mt-1 text-[12px]">
                        希望終了時刻: {formatStoreDateTime(s.events[0].occurredAt, s.room?.country?.timezone)}
                      </p>
                    </div>
                    <span
                      className="rounded-full px-3 py-1 text-[9px] font-black tracking-[0.12em]"
                      style={{ background: "#D97706", color: "#0B0E11" }}
                    >
                      承認待ち
                    </span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* LINE お問い合わせ */}
      <div className="mt-6">
        <LineContactCta />
      </div>

      <Modal
        open={correctionTarget !== null}
        onClose={() => {
          if (!isSubmittingCorrection) setCorrectionTarget(null);
        }}
        title="稼働時間の修正を申請"
        footer={
          <>
            <button
              type="button"
              className="rounded-full border px-5 py-2 text-[13px] font-bold"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setCorrectionTarget(null)}
              disabled={isSubmittingCorrection}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="rounded-full border px-5 py-2 text-[13px] font-bold disabled:opacity-50"
              style={{ borderColor: BORDER, background: PINK, color: DARK }}
              onClick={submitCorrectionRequest}
              disabled={isSubmittingCorrection || !requestedStartAt || !requestedEndAt}
            >
              {isSubmittingCorrection ? "申請中..." : "申請する"}
            </button>
          </>
        }
      >
        {correctionTarget && (
          <div className="space-y-4">
            <div className="rounded-[4px] border px-4 py-3 text-[12px]" style={{ borderColor: BORDER }}>
              <p className="font-bold">{correctionTarget.room?.name}</p>
              <p className="mt-1" style={{ opacity: 0.7 }}>
                現在: 開始 {formatStoreDateTime(correctionTarget.startedAt, correctionTarget.room?.country?.timezone)} ／ 休憩 {formatMinutes(correctionTarget.totalBreakMinutes ?? 0)} ／ 終了 {formatStoreDateTime(correctionTarget.endedAt, correctionTarget.room?.country?.timezone)}
              </p>
              <p className="mt-1" style={{ opacity: 0.7 }}>時刻は店舗の現地時刻で入力してください。管理者が承認すると反映されます。</p>
            </div>
            <label className="block">
              <span className="mb-2 block text-[13px] font-bold" style={{ color: PINK }}>修正後の開始時刻</span>
              <input
                type="datetime-local"
                value={requestedStartAt}
                max={requestedEndAt || undefined}
                onChange={(event) => setRequestedStartAt(event.target.value)}
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-[13px] font-bold" style={{ color: PINK }}>修正後の休憩時間（合計・分）</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={requestedBreakMinutes}
                onChange={(event) => setRequestedBreakMinutes(Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-[13px] font-bold" style={{ color: PINK }}>修正後の終了時刻</span>
              <input
                type="datetime-local"
                value={requestedEndAt}
                min={requestedStartAt || undefined}
                onChange={(event) => setRequestedEndAt(event.target.value)}
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-[13px] font-bold" style={{ color: PINK }}>申請理由（任意）</span>
              <textarea
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="例: 終了ボタンを押し忘れました"
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </label>
          </div>
        )}
      </Modal>

    </div>
  );
}
