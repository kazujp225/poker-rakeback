"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { getPlayerPointsSummary, getPointHistory } from "@/lib/actions/points";
import { INK, headingEn, DARK, ACCENT, PINK } from "@/lib/theme";
import { StatusPill } from "@/components/ui/status-pill";
import { LineContactCta } from "@/components/line-contact-cta";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { formatLedgerNoteForDisplay } from "@/lib/points/ledger-note";
import { manualPointHistoryLabel } from "@/lib/points/history-label";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";

type PointsSummary = NonNullable<Awaited<ReturnType<typeof getPlayerPointsSummary>>>;
type PointHistory = Awaited<ReturnType<typeof getPointHistory>>;
type HistoryFilter = "all" | "grant" | "deduct";
type PointsLoad = { playerId: string; attempt: number; historyFilter: HistoryFilter } & (
  | { status: "loading" | "error" }
  | { status: "ready"; summary: PointsSummary; history: PointHistory }
);

function entryTypeLabel(entryType: string): string {
  const labels: Record<string, string> = {
    grant: "稼働ポイント付与",
    grant_bonus: "達成報酬ボーナス",
    expire: "有効期限切れ",
    exchange_reserve: "ポイント交換",
    exchange_confirm: "ポイント交換（確定）",
    exchange_cancel: "ポイント交換（取消）",
    purchase: "店舗サービス利用",
    purchase_refund: "店舗サービス利用（返金）",
    adjust: "調整",
    point2_preload: "特典仮ポイント付与",
    point2_activate: "特典ポイント確定",
  };
  return labels[entryType] ?? entryType;
}

function isBonus(entryType: string) {
  return entryType === "grant_bonus";
}

// 店舗に紐づかない日時（ポイントの有効期限など）は日本時間で表示し、「日本時間」と明記する。
function formatJst(d: Date | string | null) {
  if (!d) return "-";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "-";
  const jst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = jst.getUTCFullYear();
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const min = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

// 稼働・店舗サービス利用に紐づく履歴は、その店舗の国の時刻で表示する。
function ledgerEntryTimezone(entry: PointHistory[number]): string | null {
  return entry.relatedSession?.room?.country?.timezone
    ?? entry.relatedPurchase?.room?.country?.timezone
    ?? null;
}

// ─── ポイントカード ───────────────────────────────────────────────────────────
function PointTypeCard({
  label,
  sublabel,
  approved,
  pending,
  pendingCount,
  accentColor,
  promoActiveCount,
}: {
  label: string;
  sublabel: string;
  approved: number;
  pending: number;
  pendingCount: number;
  accentColor: string;
  promoActiveCount?: number;
}) {
  const isPromo = accentColor === "#8B5CF6";
  return (
    <div
      className="rounded-[10px] p-5 flex flex-col gap-3 relative overflow-hidden"
      style={{
        background: "var(--surface-2)",
        border: "1px solid rgba(var(--overlay-rgb),0.10)",
      }}
    >
      {/* Accent stripe at top */}
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: accentColor }}
      />

      {/* Type label */}
      <p
        className="text-[10px] font-black tracking-[0.18em] uppercase"
        style={{ color: isPromo ? "var(--pink-ink)" : PINK }}
      >
        {label}
      </p>
      <p className="text-[11px] leading-4 whitespace-pre-line" style={{ opacity: 0.7 }}>
        {sublabel}
      </p>

      {/* Balance */}
      <div>
        <p
          className="text-[10px] font-black tracking-[0.14em] mb-1"
          style={{ color: isPromo ? "var(--pink-ink)" : PINK }}
        >
          {isPromo ? "残高" : "承認済み"}
        </p>
        <p className="text-[28px] font-black tabular-nums leading-none">
          <span className="whitespace-nowrap">{approved.toLocaleString()}</span>
          <span className="text-[12px] font-bold ml-1" style={{ opacity: 0.7 }}>
            pt
          </span>
        </p>
      </div>

      {/* Pending */}
      {pending > 0 && (
        <div
          className="rounded-[4px] px-3 py-2"
          style={{
            border: "1px solid #b8860b30",
            background: "#fff8e110",
          }}
        >
          <p
            className="text-[10px] font-black tracking-[0.12em] mb-0.5"
            style={{ color: "var(--tone-warning-ink)" }}
          >
            {`承認待ち × ${pendingCount}`}
          </p>
          <p className="text-[15px] font-black tabular-nums">
            +{pending.toLocaleString()}
            <span className="text-[11px] font-bold ml-1" style={{ opacity: 0.8 }}>
              pt (承認待ち)
            </span>
          </p>
        </div>
      )}

      {/* Active promo count */}
      {isPromo && (promoActiveCount ?? 0) > 0 && (
        <p className="text-[11px]" style={{ color: "var(--pink-ink)" }}>
          {`${promoActiveCount}件の特典進行中`}
        </p>
      )}
    </div>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────
export default function PointsPage() {
  const { data: sessionData, status } = useSession();
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [load, setLoad] = useState<PointsLoad>({ playerId: "", attempt: 0, historyFilter: "all", status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const playerId = sessionData?.user?.id ?? "";
  const isPlayer = status === "authenticated" && sessionData?.user?.role === "player";
  const hasCurrentResult = load.playerId === playerId && load.attempt === attempt && load.historyFilter === historyFilter;

  useEffect(() => {
    if (!isPlayer || !playerId) return;
    let cancelled = false;
    setLoad({ playerId, attempt, historyFilter, status: "loading" });
    Promise.all([
      getPlayerPointsSummary(playerId),
      getPointHistory(playerId, { limit: 30, direction: historyFilter }),
    ])
      .then(([summary, history]) => {
        if (!cancelled) setLoad({ playerId, attempt, historyFilter, status: "ready", summary, history });
      })
      .catch(() => {
        if (!cancelled) setLoad({ playerId, attempt, historyFilter, status: "error" });
      });
    return () => { cancelled = true; };
  }, [isPlayer, playerId, attempt, historyFilter]);

  if (status === "loading" || (isPlayer && (!hasCurrentResult || load.status === "loading"))) {
    return (
      <div
        className="min-h-screen flex justify-center items-center py-10"
        style={{ background: "var(--canvas)", color: INK }}
      >
        <div
          role="status"
          aria-label="ポイント情報を取得中"
          className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent"
          style={{ borderColor: `${ACCENT} transparent transparent transparent` }}
        />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
        <div className="mx-auto max-w-[640px] px-4 pt-16 text-center">
          <div
            className="rounded-[10px] p-8"
            style={{
              background: "var(--surface-2)",
              border: "1px solid rgba(var(--overlay-rgb),0.10)",
            }}
          >
            <p className="text-[14px] font-bold">プレイヤーとしてログインしてください。</p>
          </div>
        </div>
      </div>
    );
  }

  if (load.status !== "ready") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "var(--canvas)", color: INK }}>
        <div className="mx-auto max-w-[640px]">
          <h1 className="mb-6 text-[24px] font-black">ポイント</h1>
          <LoadErrorBanner
            message="ポイント情報を取得できませんでした。通信状態を確認して再試行してください。"
            onRetry={() => setAttempt(value => value + 1)}
          />
        </div>
      </div>
    );
  }

  const { summary, history } = load;
  const balanceText = summary.currentBalance.toLocaleString();

  return (
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mx-auto max-w-[1360px] px-4 pt-8 pb-16 md:px-6 lg:px-8 lg:pt-10">

        {/* ── Page header ── */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div>
            <span
              className="text-[11px] font-black uppercase tracking-widest"
              style={{ color: PINK }}
            >
              POINTS
            </span>
            <h1
              className="mt-2"
              style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
            >
              ポイント
            </h1>
            <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
              円建ての統一ポイント。最終稼働日から1年で有効期限が更新されます
            </p>
          </div>
          <Link
            href="/player/pay"
            className="inline-flex h-12 items-center justify-center rounded-[12px] px-6 text-[13px] font-black tracking-[0.08em] w-full sm:w-auto"
            style={{ background: ACCENT, color: DARK }}
          >
            QRでポイントを使う
          </Link>
        </div>

        {/* ── 2-column layout ── */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">

          {/* ── Left column: Balance Summary ── */}
          <div className="flex flex-col gap-4">

            {/* Total Balance Card */}
            <div
              className="rounded-[10px] p-6 relative overflow-hidden"
              style={{
                background: "var(--surface-2)",
                border: "1px solid rgba(var(--overlay-rgb),0.10)",
              }}
            >
              {/* Yellow accent line at top */}
              <div
                className="absolute top-0 left-0 right-0 h-[2px]"
                style={{ background: ACCENT }}
              />

              <p
                className="text-[10px] font-black tracking-[0.18em] mb-3 uppercase"
                style={{ color: PINK }}
              >
                合計残高
              </p>
              <p className={`${balanceText.length > 8 ? "text-[clamp(26px,6vw,32px)]" : "text-[clamp(40px,8vw,48px)]"} font-black tabular-nums leading-none`}>
                <span className="whitespace-nowrap">{balanceText}</span>
                <span className="text-[14px] font-bold ml-2" style={{ opacity: 0.7 }}>
                  pt
                </span>
              </p>
              {summary?.expiresAt && (
                <p className="text-[11px] mt-3" style={{ opacity: 0.7 }}>
                  有効期限: {formatJst(summary.expiresAt)}（日本時間）
                </p>
              )}
            </div>

            {/* Point Type Cards */}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3">
              <PointTypeCard
                label="通常"
                sublabel={"稼働時間やボーナスで\n獲得したポイント"}
                approved={summary?.normalBalance ?? 0}
                pending={summary?.pendingPoints ?? 0}
                pendingCount={summary?.pendingCount ?? 0}
                accentColor={ACCENT}
              />
              <PointTypeCard
                label="特典"
                sublabel={"条件達成後に確定する\n特典ポイント"}
                approved={summary?.promoBalance ?? 0}
                pending={0}
                pendingCount={0}
                accentColor="#8B5CF6"
                promoActiveCount={summary?.promoActiveCount ?? 0}
              />
            </div>
          </div>

          {/* ── Right column: History Panel ── */}
          <div
            className="rounded-[10px] overflow-hidden"
            style={{
              background: "var(--surface-2)",
              border: "1px solid rgba(var(--overlay-rgb),0.10)",
            }}
          >
            {/* Panel header */}
            <div className="px-5 pt-5 pb-3">
              <span
                className="text-[10px] font-black tracking-[0.18em] uppercase"
                style={{ color: PINK }}
              >
                HISTORY
              </span>
              <h2
                className="mt-2"
                style={{ ...headingEn, color: INK, fontSize: "clamp(22px, 7vw, 32px)" }}
              >
                ポイント履歴
              </h2>
              <p className="mt-2 text-[12px]">付与・減算の日時、ポイント数、理由を確認できます。</p>
              <div className="mt-3 flex gap-2" role="group" aria-label="ポイント履歴の絞り込み">
                {([["all", "すべて"], ["grant", "付与"], ["deduct", "減算"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={historyFilter === value} onClick={() => setHistoryFilter(value)}
                    className="rounded border px-4 py-2 text-[12px] font-bold" style={{ background: historyFilter === value ? ACCENT : "transparent", color: historyFilter === value ? DARK : INK }}>
                    {label}
                  </button>
                ))}
              </div>
              {history.length > 0 && (
                <p className="text-[11px] mt-1" style={{ opacity: 0.7 }}>
                  {`直近 ${history.length} 件`}
                </p>
              )}
            </div>

            {/* History rows */}
            {history.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-[14px] font-bold mb-1" style={{ opacity: 0.7 }}>
                  ポイント履歴はまだありません
                </p>
                <p className="text-[12px]" style={{ opacity: 0.7 }}>
                  稼働やポイント交換をすると、ここに履歴が表示されます
                </p>
              </div>
            ) : (
              <div>
                {history.map((e) => (
                  <div
                    key={e.id}
                    className="px-5 py-4"
                    style={{ borderBottom: "1px solid rgba(var(--overlay-rgb),0.06)" }}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-black">
                            {manualPointHistoryLabel(e) ?? entryTypeLabel(e.entryType)}
                          </span>
                          {e.entryType === "grant" && !manualPointHistoryLabel(e) && (
                            <span
                              className="inline-block rounded-full px-2 py-0.5 text-[9px] font-black tracking-[0.1em]"
                              style={{ background: ACCENT, color: DARK }}
                            >
                              PLAY
                            </span>
                          )}
                          {isBonus(e.entryType) && (
                            <span
                              className="inline-block rounded-full px-2 py-0.5 text-[9px] font-black tracking-[0.1em]"
                              style={{
                                background: "rgba(var(--overlay-rgb),0.08)",
                                color: INK,
                              }}
                            >
                              BONUS
                            </span>
                          )}
                          <StatusPill status={e.status} />
                        </div>
                        {formatLedgerNoteForDisplay(e.note) !== "-" && (
                          <p className="mt-0.5 text-[11px]" style={{ opacity: 0.7 }}>
                            {formatLedgerNoteForDisplay(e.note)}
                          </p>
                        )}
                        <p
                          className="mt-1 text-[11px] tabular-nums"
                          style={{ opacity: 0.7 }}
                        >
                          {ledgerEntryTimezone(e)
                            ? formatStoreDateTimeYmd(e.createdAt, ledgerEntryTimezone(e))
                            : `${formatJst(e.createdAt)}（日本時間）`}
                        </p>
                      </div>
                      <span
                        className="text-[16px] font-black tabular-nums whitespace-nowrap shrink-0"
                        style={{
                          color: e.pointsDelta >= 0 ? "var(--success-ink)" : "var(--danger-ink)",
                        }}
                      >
                        {e.pointsDelta >= 0 ? "+" : ""}
                        {e.pointsDelta.toLocaleString()}
                        <span className="text-[11px] ml-0.5 font-bold">
                          pt
                        </span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── LINE CTA ── */}
        <div className="mt-8">
          <LineContactCta />
        </div>
      </div>
    </div>
  );
}
