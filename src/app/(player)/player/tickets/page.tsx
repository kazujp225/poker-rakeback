"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { ConfirmModal } from "@/components/ui/modal";
import { getMyTickets, markTicketAsUsed } from "@/lib/actions/exchange";

// ─── カテゴリアイコン ───────────────────────────────────────────────────────
function CategoryIcon({ category }: { category: string }) {
  const icons: Record<string, { emoji: string; label: string; bg: string; fg: string }> = {
    lodging: { emoji: "🏨", label: "宿泊", bg: PINK, fg: "#fff" },
    meal:    { emoji: "🍽️", label: "食事", bg: SURFACE_MUTED, fg: INK },
    other:   { emoji: "🎁", label: "その他", bg: "rgba(255,255,255,0.08)", fg: INK },
  };
  const s = icons[category] ?? icons.other;
  return (
    <div className="flex items-center gap-2">
      <span className="text-[20px]">{s.emoji}</span>
      <span
        className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
        style={{ background: s.bg, color: s.fg }}
      >
        {s.label}
      </span>
    </div>
  );
}

// ─── ステータスバッジ ───────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; bg: string; fg: string; border: string }> = {
    approved: {
      label: "✓ 利用可能",
      bg: "rgba(0,200,83,0.12)",
      fg: "#00c853",
      border: "rgba(0,200,83,0.25)",
    },
    completed: {
      label: "使用済み",
      bg: "rgba(255,255,255,0.04)",
      fg: "rgba(255,255,255,0.35)",
      border: "rgba(255,255,255,0.08)",
    },
  };
  const s = map[status] ?? map.completed;
  return (
    <span
      className="inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-black tracking-[0.06em]"
      style={{ background: s.bg, color: s.fg, borderColor: s.border }}
    >
      {s.label}
    </span>
  );
}

// ─── メイン ─────────────────────────────────────────────────────────────────
export default function TicketsPage() {
  const { state } = useMockStore();
  const { auth } = state;

  const [tickets, setTickets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [useTarget, setUseTarget] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tab, setTab] = useState<"available" | "used">("available");

  const fetchTickets = async () => {
    setIsLoading(true);
    try {
      const data = await getMyTickets();
      setTickets(data);
    } catch {
      toast("チケットの取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (auth.role === "player") fetchTickets();
  }, [auth]);

  const handleUse = async (requestId: string) => {
    setIsSubmitting(true);
    try {
      const res = await markTicketAsUsed(requestId);
      if (!res.success) {
        toast(res.error || "使用済みへの変更に失敗しました", "danger");
        return;
      }
      toast("チケットを使用済みにしました", "success");
      await fetchTickets();
    } catch {
      toast("通信エラーが発生しました", "danger");
    } finally {
      setIsSubmitting(false);
      setUseTarget(null);
    }
  };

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

  const available = tickets.filter((t) => t.status === "approved");
  const used = tickets.filter((t) => t.status === "completed");
  const displayed = tab === "available" ? available : used;

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16">
        {/* Header */}
        <div className="mb-6">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            MY TICKETS
          </span>
          <h1
            className="mt-3"
            style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}
          >
            Tickets.
          </h1>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            交換済みチケットの一覧です。現地でご利用時に「使用済みにする」を押してください。
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex gap-2 mb-6">
          <button
            type="button"
            onClick={() => setTab("available")}
            className="flex-1 h-11 rounded-full text-[12px] font-black tracking-[0.1em] transition-all"
            style={{
              background: tab === "available" ? PINK : "rgba(255,255,255,0.06)",
              color: tab === "available" ? "#FFF8F6" : INK,
              border: `1px solid ${tab === "available" ? PINK : "rgba(255,255,255,0.1)"}`,
            }}
          >
            利用可能 ({available.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("used")}
            className="flex-1 h-11 rounded-full text-[12px] font-black tracking-[0.1em] transition-all"
            style={{
              background: tab === "used" ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)",
              color: INK,
              border: `1px solid rgba(255,255,255,0.1)`,
            }}
          >
            使用済み ({used.length})
          </button>
        </div>

        {/* Ticket list */}
        {isLoading ? (
          <div className="text-center py-12">
            <p className="text-[13px] font-bold animate-pulse" style={{ opacity: 0.5 }}>
              読み込み中...
            </p>
          </div>
        ) : displayed.length === 0 ? (
          <div
            className="rounded-[6px] border p-8 text-center"
            style={{ borderColor: BORDER, background: "transparent" }}
          >
            <p className="text-[16px] mb-2">🎫</p>
            <p className="text-[14px] font-bold" style={{ opacity: 0.5 }}>
              {tab === "available"
                ? "利用可能なチケットはありません"
                : "使用済みのチケットはありません"}
            </p>
            {tab === "available" && (
              <Link
                href="/player/exchange"
                className="mt-4 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-black tracking-[0.06em] transition-transform hover:-translate-y-0.5"
                style={{
                  background: PINK,
                  color: "#FFF8F6",
                  borderColor: "rgba(255,255,255,0.14)",
                }}
              >
                ポイント交換へ
                <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="grid gap-4">
            {displayed.map((ticket) => (
              <div
                key={ticket.id}
                className="rounded-[8px] border overflow-hidden transition-all"
                style={{
                  borderColor: ticket.status === "approved"
                    ? "rgba(0,200,83,0.2)"
                    : "rgba(255,255,255,0.06)",
                  background: ticket.status === "approved"
                    ? "rgba(0,200,83,0.03)"
                    : "rgba(255,255,255,0.02)",
                  opacity: ticket.status === "completed" ? 0.6 : 1,
                }}
              >
                {/* Ticket top: dashed separator pattern */}
                <div
                  className="h-[3px]"
                  style={{
                    background: ticket.status === "approved"
                      ? `repeating-linear-gradient(90deg, rgba(0,200,83,0.3) 0px, rgba(0,200,83,0.3) 8px, transparent 8px, transparent 14px)`
                      : `repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 8px, transparent 8px, transparent 14px)`,
                  }}
                />

                <div className="p-5">
                  {/* Category + Status */}
                  <div className="flex items-center justify-between mb-3">
                    <CategoryIcon category={ticket.menu?.category ?? "other"} />
                    <StatusBadge status={ticket.status} />
                  </div>

                  {/* Ticket info */}
                  <h3 className="text-[17px] font-black leading-tight" style={{ color: INK }}>
                    {ticket.menu?.name ?? "メニュー"}
                  </h3>
                  {ticket.menu?.description && (
                    <p className="mt-1.5 text-[12px] leading-5" style={{ opacity: 0.6 }}>
                      {ticket.menu.description}
                    </p>
                  )}

                  {/* Points used + Date */}
                  <div className="flex items-center justify-between mt-4">
                    <span className="text-[11px] font-bold" style={{ opacity: 0.4 }}>
                      {new Date(ticket.requestedAt).toLocaleDateString("ja-JP")} 交換
                    </span>
                    <span className="text-[15px] font-black tabular-nums" style={{ color: INK }}>
                      {ticket.pointsUsed.toLocaleString()}
                      <span className="text-[11px] font-bold" style={{ opacity: 0.5 }}>pt</span>
                    </span>
                  </div>

                  {ticket.status === "approved" && (
                    <div
                      className="mt-4 p-4 rounded-[6px] border border-dashed text-[12px] leading-5 space-y-3"
                      style={{ borderColor: BORDER, background: "rgba(255,255,255,0.02)" }}
                    >
                      <div>
                        <span className="font-bold text-[#E5E7EB] block mb-0.5">🔑 照合用コード</span>
                        <span className="font-mono text-[16px] font-black" style={{ color: PINK }}>
                          {ticket.verificationCode ?? "-"}
                        </span>
                      </div>
                      <div className="pt-3 border-t" style={{ borderColor: BORDER }}>
                        <span className="font-bold text-[#E5E7EB] block mb-1">💬 公式LINEで予約・確認</span>
                        <p className="opacity-70 mb-2">上記の照合用コードを公式LINEに送信してご予約を完了させてください。</p>
                        <a
                          href="https://line.me/R/ti/p/@poker-banana"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-black text-[#00c853] hover:underline"
                        >
                          <span>💬 BANANA公式LINEを開く</span>
                          <span className="text-[10px]">↗</span>
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Use button (only for approved) */}
                  {ticket.status === "approved" && (
                    <button
                      type="button"
                      onClick={() => setUseTarget(ticket.id)}
                      disabled={isSubmitting}
                      className="mt-4 w-full h-12 rounded-full text-[13px] font-black tracking-[0.1em] transition-all hover:scale-[1.01] active:scale-95 disabled:opacity-50"
                      style={{
                        background: `linear-gradient(135deg, ${PINK} 0%, #c41020 100%)`,
                        color: "#FFF8F6",
                        boxShadow: "0 2px 12px rgba(232,25,44,0.25)",
                      }}
                    >
                      🎫 使用済みにする
                    </button>
                  )}

                  {ticket.status === "completed" && (
                    <div
                      className="mt-4 w-full h-10 rounded-full flex items-center justify-center text-[12px] font-bold"
                      style={{ background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.3)" }}
                    >
                      使用済み
                    </div>
                  )}
                </div>

                {/* Ticket bottom: dashed separator pattern */}
                <div
                  className="h-[3px]"
                  style={{
                    background: ticket.status === "approved"
                      ? `repeating-linear-gradient(90deg, rgba(0,200,83,0.3) 0px, rgba(0,200,83,0.3) 8px, transparent 8px, transparent 14px)`
                      : `repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 8px, transparent 8px, transparent 14px)`,
                  }}
                />
              </div>
            ))}
          </div>
        )}

        {/* Link to exchange */}
        <div className="mt-8 text-center">
          <Link
            href="/player/exchange"
            className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-[12px] font-black tracking-[0.06em] transition-transform hover:-translate-y-0.5"
            style={{
              background: PINK,
              border: "1px solid rgba(255,255,255,0.14)",
              color: "#FFF8F6",
              boxShadow: "0 6px 18px rgba(232,25,44,0.22)",
            }}
          >
            <span>💱</span>
            <span>ポイント交換へ</span>
          </Link>
        </div>
      </div>

      {/* 使用確認モーダル */}
      <ConfirmModal
        open={useTarget !== null}
        onClose={() => setUseTarget(null)}
        onConfirm={() => useTarget && handleUse(useTarget)}
        title="チケットを使用済みにしますか？"
        description="この操作は取り消せません。実際に現地で利用する際に押してください。"
        confirmLabel="使用済みにする"
      />
    </div>
  );
}
