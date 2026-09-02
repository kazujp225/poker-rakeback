"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { getPlayerPointsSummary, getPointHistory } from "@/lib/actions/points";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, DARK, ACCENT } from "@/lib/theme";
import { StatusPill } from "@/components/ui/status-pill";
import { LineContactCta } from "@/components/line-contact-cta";

type PointsSummary = NonNullable<Awaited<ReturnType<typeof getPlayerPointsSummary>>>;
type PointHistory = Awaited<ReturnType<typeof getPointHistory>>;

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

// ─── ポイントカード ───────────────────────────────────────────────────────────
function PointTypeCard({
  label,
  sublabel,
  approved,
  pending,
  pendingCount,
  accent,
  promoActiveCount,
}: {
  label: string;
  sublabel: string;
  approved: number;
  pending: number;
  pendingCount: number;
  accent: string;
  promoActiveCount?: number;
}) {
  const isPromo = accent === "#7C3AED";
  return (
    <div
      className="rounded-[6px] border p-5 flex flex-col gap-3"
      style={{
        borderColor: isPromo ? "#7C3AED40" : BORDER,
        background: isPromo ? "rgba(124,58,237,0.05)" : "transparent",
      }}
    >
      {/* Type badge */}
      <div className="flex items-center gap-2">
        <span
          className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
          style={{ background: accent, color: "#FFF" }}
        >
          {label}
        </span>
      </div>
      <p className="text-[11px] opacity-50 leading-4">{sublabel}</p>

      {/* 承認済み */}
      <div>
        <p className="text-[10px] font-black tracking-[0.14em] mb-1" style={{ color: accent }}>
          {isPromo ? "残高" : "承認済み"}
        </p>
        <p className="text-[28px] font-black tabular-nums leading-none">
          {approved.toLocaleString()}
          <span className="text-[12px] font-bold ml-1" style={{ opacity: 0.5 }}>pt</span>
        </p>
      </div>

      {/* 審査中 */}
      {pending > 0 && (
        <div
          className="rounded-[4px] border px-3 py-2"
          style={{ borderColor: "#b8860b30", background: "#fff8e110" }}
        >
          <p className="text-[10px] font-black tracking-[0.12em] mb-0.5" style={{ color: "#b8860b" }}>
            承認待ち × {pendingCount}
          </p>
          <p className="text-[15px] font-black tabular-nums">
            +{pending.toLocaleString()}
            <span className="text-[11px] font-bold ml-1" style={{ opacity: 0.8 }}>pt (承認待ち)</span>
          </p>
        </div>
      )}

      {/* 特典進行中 */}
      {isPromo && (promoActiveCount ?? 0) > 0 && (
        <p className="text-[11px]" style={{ color: "#7C3AED" }}>
          {promoActiveCount}件の特典進行中
        </p>
      )}
    </div>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────
export default function PointsPage() {
  const { data: sessionData, status } = useSession();
  const [summary, setSummary] = useState<PointsSummary | null>(null);
  const [history, setHistory] = useState<PointHistory>([]);
  const [isLoading, setIsLoading] = useState(true);

  const playerId = sessionData?.user?.id ?? "";

  useEffect(() => {
    if (status === "loading") return;
    if (status !== "authenticated" || !playerId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    Promise.all([
      getPlayerPointsSummary(playerId),
      getPointHistory(playerId, { limit: 30 }),
    ])
      .then(([s, h]) => {
        setSummary(s);
        setHistory(h);
      })
      .finally(() => setIsLoading(false));
  }, [status, playerId]);

  if (status === "loading" || isLoading) {
    return (
      <div className="min-h-screen flex justify-center items-center py-10" style={{ background: "var(--canvas)", color: INK }}>
        <div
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
          <div className="rounded-[6px] border p-8" style={{ borderColor: BORDER, background: "transparent" }}>
            <p className="text-[14px] font-bold">プレイヤーとしてログインしてください。</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mx-auto w-full min-w-0 max-w-[640px] px-4 pt-8 pb-16 lg:max-w-none lg:px-6 lg:pt-10">

        {/* Header */}
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span
              className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
              style={{ background: ACCENT, color: DARK }}
            >
              POINTS
            </span>
            <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}>
              Points
            </h1>
            <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
              円建ての統一ポイント。最終稼働日から1年で有効期限が更新されます
            </p>
          </div>
          <Link
            href="/player/pay"
            className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.08em]"
            style={{ background: ACCENT, color: DARK, borderColor: BORDER }}
          >
            QRでポイントを使う
          </Link>
        </div>

        {/* lg以上は「左＝残高サマリー / 右＝履歴」の2カラム */}
        <div className="lg:grid lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start lg:gap-10">
          <div>
        {/* 合計残高 */}
        <div
          className="rounded-[6px] border p-5 mb-4"
          style={{ borderColor: BORDER, background: SURFACE_MUTED }}
        >
          <p className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>
            TOTAL BALANCE
          </p>
          <p className="text-[40px] font-black tabular-nums leading-none">
            {(summary?.currentBalance ?? 0).toLocaleString()}
            <span className="text-[16px] font-bold ml-2" style={{ opacity: 0.5 }}>pt</span>
          </p>
          {summary?.expiresAt && (
            <p className="text-[11px] mt-2" style={{ opacity: 0.5 }}>
              有効期限: {formatJst(summary.expiresAt)}
            </p>
          )}
        </div>

        {/* 2種類ポイントカード — 通常 / 特典 */}
        <div className="grid grid-cols-2 gap-3 mb-8">
          <PointTypeCard
            label="通常"
            sublabel={"稼働時間やボーナスで\n獲得したポイント"}
            approved={summary?.normalBalance ?? 0}
            pending={summary?.pendingPoints ?? 0}
            pendingCount={summary?.pendingCount ?? 0}
            accent={PINK}
          />
          <PointTypeCard
            label="特典"
            sublabel={"条件達成後に確定する\n特典ポイント"}
            approved={summary?.promoBalance ?? 0}
            pending={0}
            pendingCount={0}
            accent="#7C3AED"
            promoActiveCount={summary?.promoActiveCount ?? 0}
          />
        </div>
          </div>

          <div>
        {/* 履歴 */}
        <div className="mb-4 lg:mb-4">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: ACCENT, color: DARK }}
          >
            HISTORY
          </span>
          <h2 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(22px, 7vw, 32px)" }}>
            ポイント履歴
          </h2>
        </div>

        <div
          className="overflow-hidden rounded-[6px] border"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          {history.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold" style={{ opacity: 0.5 }}>
                履歴がありません
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "rgba(var(--overlay-rgb),0.06)" }}>
              {history.map((e) => (
                <div key={e.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-black">{entryTypeLabel(e.entryType)}</span>
                        {/* ボーナス種別バッジ */}
                        {isBonus(e.entryType) && (
                          <span
                            className="inline-block rounded-full px-2 py-0.5 text-[9px] font-black tracking-[0.1em]"
                            style={{ background: SURFACE_MUTED, color: INK }}
                          >
                            BONUS
                          </span>
                        )}
                        {e.entryType === "grant" && (
                          <span
                            className="inline-block rounded-full px-2 py-0.5 text-[9px] font-black tracking-[0.1em]"
                            style={{ background: ACCENT, color: DARK }}
                          >
                            PLAY
                          </span>
                        )}
                        <StatusPill status={e.status} />
                      </div>
                      {e.note && (
                        <p className="mt-0.5 text-[11px]" style={{ opacity: 0.5 }}>
                          {e.note}
                        </p>
                      )}
                      <p className="mt-1 text-[11px]" style={{ opacity: 0.4 }}>
                        {formatJst(e.createdAt)}
                      </p>
                    </div>
                    <span
                      className="text-[16px] font-black tabular-nums whitespace-nowrap"
                      style={{ color: e.pointsDelta >= 0 ? "#00772f" : "#c4233b" }}
                    >
                      {e.pointsDelta >= 0 ? "+" : ""}
                      {e.pointsDelta.toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
          </div>
        </div>
      </div>

      {/* LINE お問い合わせ */}
      <div className="mt-6">
        <LineContactCta />
      </div>

    </div>
  );
}
