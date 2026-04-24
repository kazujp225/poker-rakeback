"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, YELLOW, CREAM, headingEn, BORDER , SOFT_PINK } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal } from "@/components/ui/modal";
import { formatJst, getPlayerBalance } from "@/lib/mock-store/selectors";

function StatusPill({ status, label }: { status: string; label: string }) {
  const map: Record<string, { bg: string; fg: string }> = {
    requested: { bg: YELLOW, fg: INK },
    approved: { bg: PINK, fg: "#fff" },
    rejected: { bg: "#c4233b", fg: "#fff" },
    completed: { bg: "#00963c", fg: "#fff" },
    cancelled: { bg: "rgba(255,255,255,0.05)", fg: INK },
  };
  const s = map[status] ?? { bg: "rgba(255,255,255,0.05)", fg: INK };
  return (
    <span
      className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
      style={{ background: s.bg, color: s.fg }}
    >
      {label}
    </span>
  );
}

function CategoryPill({ category }: { category: string }) {
  const map: Record<string, { text: string; bg: string; fg: string }> = {
    lodging: { text: "宿泊", bg: PINK, fg: "#fff" },
    meal: { text: "食事", bg: YELLOW, fg: INK },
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
  const { state, setState } = useMockStore();
  const { auth } = state;
  const [selected, setSelected] = useState<string | null>(null);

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
  const playerId = auth.playerId;
  const balance = getPlayerBalance(state, playerId);
  const menus = state.exchangeMenus.filter((m) => m.status === "active").sort((a, b) => a.sortOrder - b.sortOrder);
  const myRequests = state.exchangeRequests
    .filter((r) => r.playerId === playerId)
    .sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));

  function request(menuId: string) {
    const menu = menus.find((m) => m.id === menuId);
    if (!menu) return;
    const now = new Date().toISOString();
    const exchangeId = `ex-${nanoid(8)}`;
    const ledgerId = `le-${nanoid(8)}`;
    setState((prev) => {
      // 最新残高を setState updater 内で再計算（連打レース対策）
      const currentBalance = prev.ledger
        .filter((e) => e.playerId === playerId && e.status === "applied")
        .reduce((acc, e) => (e.createdAt > acc.createdAt ? e : acc), {
          createdAt: "",
          balanceAfter: 0,
        } as { createdAt: string; balanceAfter: number }).balanceAfter;
      if (currentBalance < menu.pricePoints) {
        return prev;
      }
      const balanceAfter = currentBalance - menu.pricePoints;
      return {
        ...prev,
        exchangeRequests: [
          ...prev.exchangeRequests,
          {
            id: exchangeId,
            playerId,
            menuId,
            pointsUsed: menu.pricePoints,
            status: "requested",
            requestedAt: now,
          },
        ],
        // 申請時に台帳で予約（applied で即座に残高を減算、承認/却下は後続でconfirm/cancelを追加）
        ledger: [
          ...prev.ledger,
          {
            id: ledgerId,
            playerId,
            entryType: "exchange_reserve",
            pointsDelta: -menu.pricePoints,
            balanceAfter,
            relatedExchangeId: exchangeId,
            status: "applied",
            effectiveAt: now,
            createdAt: now,
            note: menu.name,
          },
        ],
      };
    });
    setSelected(null);
    toast("交換リクエストを送信しました（残高から予約差引）", "success");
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
            EXCHANGE
          </span>
          <h1
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
          >
            Exchange.
          </h1>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            宿泊・食事券などへの交換リクエスト
          </p>
        </div>

        {/* Balance Alert */}
        <div
          className="mb-6 rounded-[6px] border p-5"
          style={{ borderColor: BORDER, background: "transparent" }}
        >
          <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            YOUR BALANCE
          </div>
          <p className="mt-2 text-[28px] font-black tabular-nums">
            {balance.toLocaleString()}
            <span className="text-[13px] font-bold" style={{ opacity: 0.5 }}>pt</span>
          </p>
          <p className="mt-1 text-[12px] leading-5" style={{ opacity: 0.6 }}>
            承認後の具体的なやり取りは公式LINE（モック: @poker-banana）で行います。
          </p>
        </div>

        {/* Exchange Menus */}
        <div className="grid gap-3 md:grid-cols-2 mb-8">
          {menus.map((m) => {
            const canRequest = balance >= m.pricePoints;
            return (
              <div
                key={m.id}
                className="rounded-[6px] border p-5 transition-opacity"
                style={{
                  borderColor: BORDER,
                  background: "transparent",
                  opacity: canRequest ? 1 : 0.5,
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
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!canRequest}
                    onClick={() => setSelected(m.id)}
                    className="inline-flex h-10 items-center justify-center rounded-full border px-5 text-[11px] font-black tracking-[0.1em] transition-colors disabled:cursor-not-allowed"
                    style={{
                      background: canRequest ? DARK : "rgba(255,255,255,0.05)",
                      color: canRequest ? "#fff" : INK,
                      borderColor: BORDER,
                      opacity: canRequest ? 1 : 0.4,
                    }}
                  >
                    {canRequest ? "交換を申請" : "残高不足"}
                  </button>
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
          {myRequests.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold" style={{ opacity: 0.5 }}>
                まだ申請がありません
              </p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "rgba(36,25,22,0.1)" }}>
              {myRequests.map((r) => {
                const menu = state.exchangeMenus.find((m) => m.id === r.menuId);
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
                            {menu?.name ?? "-"}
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
