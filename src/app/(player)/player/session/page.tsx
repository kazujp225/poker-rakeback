"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useMockStore } from "@/lib/mock-store/provider";
import {
  getActiveSession,
  getPlayerSessionHistory,
  requestSessionEndCorrection,
} from "@/lib/actions/sessions";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, inputCls } from "@/lib/theme";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { LineContactCta } from "@/components/line-contact-cta";

type ActiveSession = Awaited<ReturnType<typeof getActiveSession>>;
type SessionHistory = Awaited<ReturnType<typeof getPlayerSessionHistory>>;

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

function formatMinutes(m: number) {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return h > 0 ? `${h}時間${min}分` : `${min}分`;
}

function isoToLocalInput(iso: Date | string) {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value: string) {
  return new Date(value).toISOString();
}

export default function SessionIndexPage() {
  const { data: sessionData, status } = useSession();
  const { state } = useMockStore();
  const mockPlayerId = state.auth.role === "player" ? state.auth.playerId : (state.players[0]?.id ?? "p-1");
  const playerId = sessionData?.user?.role === "player" ? sessionData.user.id : mockPlayerId;
  const [active, setActive] = useState<ActiveSession>(null);
  const [history, setHistory] = useState<SessionHistory>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [correctionTarget, setCorrectionTarget] = useState<SessionHistory[number] | null>(null);
  const [requestedStartAt, setRequestedStartAt] = useState("");
  const [requestedEndAt, setRequestedEndAt] = useState("");
  const [requestedBreakMinutes, setRequestedBreakMinutes] = useState(0);
  const [correctionReason, setCorrectionReason] = useState("");
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setIsLoading(true);
        if (playerId) {
          const [a, h] = await Promise.all([
            getActiveSession(playerId).catch(() => null),
            getPlayerSessionHistory(playerId, 20).catch(() => []),
          ]);
          if (mounted) {
            setActive(a);
            setHistory(h);
          }
        }
      } catch (err) {
        console.error("Failed to load session data:", err);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, [playerId, status]);

  if (isLoading) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "#0B0E11", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${PINK} transparent transparent transparent` }} />
      </div>
    );
  }

  function openCorrectionRequest(session: SessionHistory[number]) {
    setCorrectionTarget(session);
    setRequestedStartAt(isoToLocalInput(session.startedAt));
    setRequestedEndAt(
      isoToLocalInput(session.endedAt ?? new Date()),
    );
    setRequestedBreakMinutes(session.totalBreakMinutes ?? 0);
    setCorrectionReason("");
  }

  async function submitCorrectionRequest() {
    if (!correctionTarget || !requestedStartAt || !requestedEndAt) {
      toast("修正後の開始・終了時刻を入力してください", "warning");
      return;
    }

    setIsSubmittingCorrection(true);
    const result = await requestSessionEndCorrection({
      sessionId: correctionTarget.id,
      startedAt: localInputToIso(requestedStartAt),
      endedAt: localInputToIso(requestedEndAt),
      totalBreakMinutes: requestedBreakMinutes,
      reason: correctionReason,
    });

    if (result.success) {
      const nextHistory = await getPlayerSessionHistory(playerId, 20);
      setHistory(nextHistory);
      setCorrectionTarget(null);
      toast("開始・休憩・終了時刻の修正を申請しました", "success");
    } else {
      toast(result.error ?? "修正申請に失敗しました", "danger");
    }
    setIsSubmittingCorrection(false);
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "#0B0E11", color: INK }}>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Session</h1>
        <p className="text-[13px] mt-2 opacity-60">稼働の開始・再開・履歴</p>
      </div>

      {/* Active session card */}
      {active ? (
        <div
          className="rounded-[6px] border-2 px-6 py-6 mb-6"
          style={{ borderColor: SURFACE_MUTED, background: "transparent" }}
        >
          <div className="flex items-center justify-between mb-3">
            <span
              className="inline-block rounded-full px-3 py-1 text-[11px] font-black tracking-[0.18em]"
              style={{ background: PINK, color: "#FFF8F6" }}
            >
              {active.status === "active" ? "ACTIVE" : "BREAK"}
            </span>
            <span className="text-[12px] opacity-50">開始: {formatJst(active.startedAt)}</span>
          </div>
          <h2 className="text-[20px] font-bold mb-1">{active.room?.name}</h2>
          <p className="text-[14px] opacity-60 mb-4">
            {active.currentRateLabel} ／ 席#{active.currentSeatNo}
          </p>
          <Link href="/player/session/active">
            <button
              className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80"
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            >
              稼働画面へ
            </button>
          </Link>
        </div>
      ) : (
        <div
          className="rounded-[6px] border px-6 py-5 mb-6"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>INFO</p>
          <p className="text-[14px]">承認済みの店舗を選んでセッションを開始してください。</p>
        </div>
      )}

      {/* Start button */}
      <div className="flex justify-end mb-8">
        <Link href="/player/session/start">
          <button
            className="rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            disabled={!!active}
          >
            新しい稼働を開始
          </button>
        </Link>
      </div>

      {/* History */}
      <div className="mb-4">
        <p className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>HISTORY</p>
      </div>

      {history.length === 0 ? (
        <div
          className="rounded-[6px] border px-6 py-8 text-center"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <p className="text-[14px] opacity-50">まだ稼働履歴がありません</p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((s) => (
            <div
              key={s.id}
              className="rounded-[6px] border px-5 py-4"
              style={{ borderColor: BORDER, background: "transparent" }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[12px] opacity-50 tabular-nums">{formatJst(s.startedAt)}</span>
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
              <p className="text-[15px] font-bold mb-1">{s.room?.name}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] opacity-60">
                <span>{s.currentRateLabel ?? "-"}</span>
                <span className="tabular-nums">稼働 {formatMinutes(s.totalPlayMinutes ?? 0)}</span>
                <span className="tabular-nums">休憩 {formatMinutes(s.totalBreakMinutes ?? 0)}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3" style={{ borderColor: `${BORDER}44` }}>
                <div className="text-[12px] tabular-nums" style={{ color: INK, opacity: 0.55 }}>
                  開始 {formatJst(s.startedAt)} ／ 終了 {s.endedAt ? formatJst(s.endedAt) : "-"}
                </div>
                {!s.events[0] && (
                  <button
                    type="button"
                    onClick={() => openCorrectionRequest(s)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition-all hover:scale-105 shadow-sm"
                    style={{ borderColor: "rgba(250, 204, 21, 0.4)", color: "#FACC15", background: "rgba(250, 204, 21, 0.08)" }}
                  >
                    <span>✏️ 開始・休憩・終了時刻の修正依頼</span>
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
                        希望終了時刻: {formatJst(s.events[0].occurredAt)}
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
        title="開始・休憩・終了時刻の修正を申請"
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
              style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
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
            <div
              className="rounded-[4px] border px-4 py-3 text-[12px]"
              style={{ borderColor: BORDER, background: "rgba(255,255,255,0.02)" }}
            >
              <p className="font-bold">{correctionTarget.room?.name}</p>
              <p className="mt-1 opacity-60">
                現在: 開始 {formatJst(correctionTarget.startedAt)} ／ 休憩 {formatMinutes(correctionTarget.totalBreakMinutes ?? 0)} ／ 終了 {correctionTarget.endedAt ? formatJst(correctionTarget.endedAt) : "-"}
              </p>
            </div>
            <div>
              <label className="mb-2 block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                修正後の開始時刻
              </label>
              <input
                type="datetime-local"
                value={requestedStartAt}
                max={requestedEndAt || isoToLocalInput(new Date())}
                onChange={(event) => setRequestedStartAt(event.target.value)}
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </div>
            <div>
              <label className="mb-2 block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                修正後の休憩時間（合計・分）
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={requestedBreakMinutes}
                onChange={(event) => setRequestedBreakMinutes(Math.max(0, Number(event.target.value) || 0))}
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </div>
            <div>
              <label className="mb-2 block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                修正後の終了時刻
              </label>
              <input
                type="datetime-local"
                value={requestedEndAt}
                min={requestedStartAt}
                max={isoToLocalInput(new Date())}
                onChange={(event) => setRequestedEndAt(event.target.value)}
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </div>
            <div>
              <label className="mb-2 block text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                申請理由（任意）
              </label>
              <textarea
                value={correctionReason}
                onChange={(event) => setCorrectionReason(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="開始・休憩・終了時刻を修正する理由"
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
