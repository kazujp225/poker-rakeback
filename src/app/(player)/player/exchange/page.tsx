"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { formatJst } from "@/lib/mock-store/selectors";
import { createExchangeRequest, getMyExchangeRequests, getExchangeMenus } from "@/lib/actions/exchange";
import { getPlayerPointsSummary } from "@/lib/actions/points";

function CategoryPill({ category }: { category: string }) {
  const map: Record<string, { text: string; bg: string; fg: string }> = {
    lodging: { text: "宿泊", bg: PINK, fg: "#fff" },
    meal: { text: "食事", bg: SURFACE_MUTED, fg: INK },
  };
  const s = map[category] ?? { text: "その他", bg: "rgba(255,255,255,0.05)", fg: INK };
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      style={{ background: s.bg, color: s.fg }}
    >
      {s.text}
    </span>
  );
}

export default function ExchangePage() {
  const { state } = useMockStore();
  const { auth } = state;
  const [selected, setSelected] = useState<string | null>(null);

  // DBからのデータ用ステート
  const [balance, setBalance] = useState<number>(0);
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [menus, setMenus] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = async () => {
    if (auth.role !== "player") return;
    setIsLoading(true);
    try {
      const [summary, reqs, dbMenus] = await Promise.all([
        getPlayerPointsSummary(auth.playerId),
        getMyExchangeRequests(),
        getExchangeMenus(),
      ]);
      setBalance(summary.currentBalance);
      setMyRequests(reqs);
      setMenus(dbMenus);
    } catch (e) {
      toast("データ取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [auth]);

  if (auth.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
        <div className="mx-auto max-w-[640px] px-4 pt-16 text-center">
          <div
            className="rounded-[6px] border p-8"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <p className="text-[14px] font-bold">プレイヤーとしてログインしてください。</p>
          </div>
        </div>
      </div>
    );
  }

  async function request(menuId: string) {
    const menu = menus.find((m) => m.id === menuId);
    if (!menu) return;
    
    setIsSubmitting(true);
    try {
      const res = await createExchangeRequest(menuId, menu.pricePoints, menu.name);
      if (!res.success) {
        toast(res.error || "申請に失敗しました", "danger");
        return;
      }
      toast("交換リクエストを送信しました", "success");
      await fetchData();
    } catch (e) {
      toast("通信エラーが発生しました", "danger");
    } finally {
      setIsSubmitting(false);
      setSelected(null);
    }
  }

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16">
        {/* Header */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            POINT EXCHANGE
          </span>
          <h1
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
          >
            Point Exchange.
          </h1>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            宿泊・食事券などへの交換リクエスト
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/player/points"
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-black tracking-[0.06em] transition-transform hover:-translate-y-0.5"
              style={{
                background: "transparent",
                color: INK,
                borderColor: BORDER,
              }}
            >
              ← 戻る
            </Link>
            <Link
              href="/player/tickets"
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-black tracking-[0.06em] transition-transform hover:-translate-y-0.5"
              style={{
                background: PINK,
                color: "#FFF8F6",
                borderColor: "rgba(255,255,255,0.14)",
              }}
            >
              交換済みチケットを見る
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>

        {/* Balance Alert */}
        <div
          className="mb-6 rounded-[6px] border p-5"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            YOUR BALANCE
          </div>
          {isLoading ? (
            <div className="mt-2 h-[42px] w-24 animate-pulse rounded bg-white/5" />
          ) : (
            <p className="mt-2 text-[28px] font-black tabular-nums">
              {balance.toLocaleString()}
              <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
            </p>
          )}
          <p className="mt-1 text-[12px] leading-5" style={{ opacity: 0.6 }}>
            承認後の具体的なやり取りは公式LINE（モック: @poker-banana）で行います。
          </p>
        </div>

        {/* Exchange Menus */}
        <div className="grid gap-3 md:grid-cols-2 mb-8">
          {menus.map((m) => {
            const canRequest = balance >= m.pricePoints;
            const shortage = Math.max(m.pricePoints - balance, 0);
            return (
              <div
                key={m.id}
                className="rounded-[6px] border p-5 transition-opacity"
                style={{
                  borderColor: BORDER,
                  background: "transparent",
                  opacity: canRequest ? 1 : 0.82,
                }}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <CategoryPill category={m.category} />
                    <h3 className="mt-2 text-[15px] font-black">{m.name}</h3>
                    <p className="mt-1 text-[12px] leading-5" style={{ opacity: 0.6 }}>
                      {m.description}
                    </p>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <span className="text-[22px] font-black tabular-nums">
                      {m.pricePoints.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-bold" style={{ opacity: 0.5 }}>pt</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {canRequest ? (
                    <button
                      type="button"
                      disabled={isLoading || isSubmitting}
                      onClick={() => setSelected(m.id)}
                      className="inline-flex h-10 items-center justify-center rounded-full border px-5 text-[11px] font-black tracking-[0.1em] transition-colors disabled:cursor-not-allowed"
                      style={{
                        background: DARK,
                        color: "#fff",
                        borderColor: BORDER,
                      }}
                    >
                      交換を申請
                    </button>
                  ) : (
                    <>
                      <span
                        className="inline-flex h-10 items-center justify-center rounded-full border px-5 text-[11px] font-black tracking-[0.08em]"
                        style={{
                          background: "rgba(255,255,255,0.05)",
                          color: INK,
                          borderColor: BORDER,
                          opacity: 0.72,
                        }}
                      >
                        残高不足
                      </span>
                      <p className="text-right text-[11px] font-bold leading-4" style={{ color: PINK }}>
                        あと{shortage.toLocaleString()}ptで交換可能
                      </p>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Request History */}
        <div className="mb-4">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            HISTORY
          </span>
          <h2
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(22px, 7vw, 32px)" }}
          >
            Requests.
          </h2>
        </div>

        <div
          className="overflow-hidden rounded-[6px] border"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          {isLoading ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold animate-pulse" style={{ opacity: 0.5 }}>
                読み込み中...
              </p>
            </div>
          ) : myRequests.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold" style={{ opacity: 0.5 }}>
                まだ申請がありません
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: BORDER }}>
              {myRequests.map((r) => {
                const statusLabels: Record<string, string> = {
                  requested: "申請中",
                  approved: "承認済",
                  rejected: "却下",
                  completed: "完了",
                  cancelled: "取消",
                };
                return (
                  <div key={r.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-black">
                            {r.menu?.name ?? "-"}
                          </span>
                          <StatusPill status={r.status} label={statusLabels[r.status] ?? r.status} />
                        </div>
                        <p className="mt-1 text-[11px]" style={{ opacity: 0.4 }}>
                          {formatJst(r.requestedAt)}
                        </p>
                      </div>
                      <span className="text-[15px] font-black tabular-nums whitespace-nowrap">
                        {r.pointsUsed.toLocaleString()}pt
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={selected !== null}
        onClose={() => setSelected(null)}
        onConfirm={() => selected && request(selected)}
        title="交換を申請しますか？"
        description={`このリクエストは管理者の承認後、公式LINEで個別にやり取りします。残高から ${selected ? menus.find((m) => m.id === selected)?.pricePoints.toLocaleString() : ""} pt 差し引きます。`}
        confirmLabel="申請する"
      />
    </div>
  );
}
