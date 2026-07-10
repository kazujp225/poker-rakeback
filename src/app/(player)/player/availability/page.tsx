"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  addAvailability,
  deleteAvailability,
  updateAvailabilityEndDate,
  getMyAvailabilities,
  type PlayerAvailability,
} from "@/lib/actions/availability";
import { getActiveCountries } from "@/lib/actions/sessions";
import { getMyUnapprovedAllocations } from "@/lib/actions/points";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";

// ─── 定数 ───────────────────────────────────────────────────────────────────

const SLOT_LABEL: Record<string, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
  night: "深夜",
};
const SLOT_TIME_RANGE: Record<string, string> = {
  morning: "06:00-12:00",
  afternoon: "12:00-18:00",
  evening: "18:00-24:00",
  night: "00:00-06:00",
};
const ALL_SLOTS = ["morning", "afternoon", "evening", "night"] as const;

function formatDate(iso: string) {
  return iso.replace(/-/g, "/");
}

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (24 * 3600 * 1000));
}

function getEndDateWarning(endDate: string): { level: "danger" | "warning" | null; message: string } {
  const days = daysUntil(endDate);
  if (days < -7) return { level: "danger", message: `終了日から${Math.abs(days)}日経過 — プロモ終了済み` };
  if (days < 0) return { level: "warning", message: `終了日から${Math.abs(days)}日経過（猶予あと${7 + days}日）` };
  if (days <= 7) return { level: "warning", message: `終了日まであと${days}日` };
  return { level: null, message: "" };
}

type Country = Awaited<ReturnType<typeof getActiveCountries>>[number];
type ActivePromoAllocation = Awaited<ReturnType<typeof getMyUnapprovedAllocations>>[number];
type PromoApplicationView = {
  id: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved" | "rejected";
  shopApprovals?: Array<{ roomId: string; shopStatus: string }>;
};

// ─── メインページ ────────────────────────────────────────────────────────────

export default function AvailabilityPage() {
  const { data: sessionData, status } = useSession();

  const [countries, setCountries] = useState<Country[]>([]);
  const [availabilities, setAvailabilities] = useState<PlayerAvailability[]>([]);
  const [promoApplication, setPromoApplication] = useState<PromoApplicationView | null>(null);
  const [promoAllocations, setPromoAllocations] = useState<ActivePromoAllocation[]>([]);
  const [activeSession, setActiveSession] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // フォーム状態
  const [countryId, setCountryId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [slots, setSlots] = useState<Record<string, boolean>>({
    morning: false, afternoon: false, evening: true, night: false,
  });

  // 編集状態
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEndDate, setEditEndDate] = useState("");

  const playerId = sessionData?.user?.id ?? "";

  const fetchData = useCallback(async () => {
    if (!playerId) return;
    const [cs, avs, activeSess, allocations, promoRes] = await Promise.all([
      getActiveCountries(),
      getMyAvailabilities(playerId),
      import("@/lib/actions/sessions").then(({ getActiveSessionWithDetails }) =>
        getActiveSessionWithDetails(playerId)
      ),
      getMyUnapprovedAllocations().catch(() => []),
      fetch("/api/promo/me").then((res) => res.json()).catch(() => ({ application: null })),
    ]);
    setCountries(cs);
    setAvailabilities(avs);
    setActiveSession(activeSess);
    setPromoAllocations(allocations.filter((a) => a.status === "active"));
    setPromoApplication(promoRes?.application ?? null);
    if (cs.length > 0 && !countryId) setCountryId(cs[0].id);
  }, [playerId, countryId]);

  useEffect(() => {
    if (status === "loading") return;
    setIsLoading(true);
    fetchData().finally(() => setIsLoading(false));
  }, [status, playerId]);

  if (status === "loading" || isLoading) {
    return (
      <div className="min-h-screen flex justify-center items-center" style={{ background: "#0B0E11", color: INK }}>
        <div
          className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent"
          style={{ borderColor: `${PINK} transparent transparent transparent` }}
        />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
        <div className="mx-auto max-w-[640px] px-4 pt-16 text-center">
          <div className="rounded-[6px] border p-8" style={{ borderColor: BORDER, background: "transparent" }}>
            <p className="text-[14px] font-bold">プレイヤーとしてログインしてください。</p>
          </div>
        </div>
      </div>
    );
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const selected = ALL_SLOTS.filter((k) => slots[k]);
    if (!startDate || !endDate) { toast("日付を入力してください", "danger"); return; }
    if (endDate <= startDate) { toast("終了日は開始日より後にしてください", "danger"); return; }
    if (selected.length === 0) { toast("時間帯を1つ以上選択してください", "danger"); return; }

    setIsSubmitting(true);
    const result = await addAvailability({ countryId, startDate, endDate, timeSlots: selected });
    setIsSubmitting(false);

    if (result.success) {
      toast("稼働可能日を登録しました", "success");
      setStartDate(""); setEndDate("");
      await fetchData();
    } else {
      toast(result.error, "danger");
    }
  }

  async function handleDelete(id: string) {
    const result = await deleteAvailability(id);
    if (result.success) { toast("削除しました", "info"); await fetchData(); }
    else toast(result.error, "danger");
  }

  async function handleUpdateEndDate(id: string) {
    if (!editEndDate) { toast("新しい終了日を入力してください", "danger"); return; }
    const result = await updateAvailabilityEndDate(id, editEndDate);
    if (result.success) {
      toast("終了日を更新しました", "success");
      setEditingId(null); setEditEndDate("");
      await fetchData();
    } else {
      toast(result.error, "danger");
    }
  }

  const inputStyle = {
    borderColor: "#555",
    background: "#0B0E11",
    color: INK,
  };
  const approvedShopCount = promoApplication?.shopApprovals?.filter((s) => s.shopStatus === "approved").length ?? 0;
  const applicationCountry = promoApplication
    ? countries.find((c) => c.id === promoApplication.countryId)
    : null;

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16">

        {/* Header */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            SCHEDULE
          </span>
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}>
            Availability.
          </h1>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            訪問予定の日程と時間帯を登録。終了日から7日以内であれば予定を変更できます。
          </p>
        </div>

        {/* ── 予定登録の目的 ── */}
        <div className="mb-8 rounded-[6px] border px-4 py-3" style={{ borderColor: `${BORDER}99`, background: "rgba(255,255,255,0.03)" }}>
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            WHY REGISTER?
          </p>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            予定を登録すると、店舗側が来店予定を把握できます。プロモーション対象として管理されます。
          </p>
        </div>

        {/* ── 適用中プロモ ── */}
        <div className="mb-8 rounded-[6px] border p-5" style={{ borderColor: `${BORDER}99`, background: "transparent" }}>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                ACTIVE PROMO
              </p>
              <h2 className="mt-1 text-[16px] font-black">適用中のプロモーション</h2>
            </div>
            <span
              className="rounded-full border px-3 py-1 text-[10px] font-black"
              style={{
                borderColor: `${BORDER}99`,
                color: promoAllocations.length > 0 || promoApplication?.adminStatus === "approved" ? "#9EF0B7" : `${INK}80`,
              }}
            >
              {promoAllocations.length > 0 || promoApplication?.adminStatus === "approved" ? "適用中" : "未適用"}
            </span>
          </div>

          {promoAllocations.length > 0 ? (
            <div className="space-y-3">
              {promoAllocations.map((promo) => {
                const completed = Math.min(promo.completedHours, promo.requiredHours);
                const progress = promo.requiredHours > 0
                  ? Math.min(100, Math.round((completed / promo.requiredHours) * 100))
                  : 0;
                return (
                  <div key={promo.id} className="rounded-[4px] border p-3" style={{ borderColor: `${BORDER}55` }}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-black">{promo.promotionId}</p>
                        <p className="mt-1 text-[12px]" style={{ opacity: 0.58 }}>
                          {completed}h / {promo.requiredHours}h 消化
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[14px] font-black tabular-nums">{promo.remainingPoints.toLocaleString()}pt</p>
                        <p className="text-[10px] font-bold" style={{ opacity: 0.5 }}>残り</p>
                      </div>
                    </div>
                    <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                      <div className="h-full rounded-full" style={{ width: `${progress}%`, background: PINK }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : promoApplication?.adminStatus === "approved" ? (
            <div className="rounded-[4px] border p-3" style={{ borderColor: `${BORDER}55` }}>
              <p className="text-[13px] font-black">{applicationCountry?.name ?? "承認済みプロモ申込"}</p>
              <p className="mt-1 text-[12px]" style={{ opacity: 0.58 }}>
                対象期間: {formatDate(promoApplication.visitStartDate)} 〜 {formatDate(promoApplication.visitEndDate)}
              </p>
              <p className="mt-1 text-[12px]" style={{ opacity: 0.58 }}>
                店舗承認: {approvedShopCount}件
              </p>
            </div>
          ) : promoApplication?.adminStatus === "pending" ? (
            <p className="text-[13px] leading-6" style={{ opacity: 0.62 }}>
              プロモ申込は管理者確認中です。承認後、この画面で適用内容を確認できます。
            </p>
          ) : (
            <p className="text-[13px] leading-6" style={{ opacity: 0.62 }}>
              現在適用中のプロモーションはありません。プロモ申込後、承認された内容がここに表示されます。
            </p>
          )}
        </div>

        {/* ── 入力フォーム ── */}
        <div className="mb-8 rounded-[6px] border p-5" style={{ borderColor: BORDER, background: "transparent" }}>
          <div className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>
            NEW ENTRY
          </div>
          <form onSubmit={handleAdd}>
            {/* 訪問国 */}
            <div className="mb-4">
              <label className="block text-[12px] font-black mb-1.5">
                訪問国 <span style={{ color: PINK }}>*</span>
              </label>
              <select
                value={countryId}
                onChange={(e) => setCountryId(e.target.value)}
                className="w-full h-11 rounded-[3px] border px-4 text-[13px] font-bold appearance-none"
                style={inputStyle}
              >
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* 日付 */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label className="block text-[12px] font-black mb-1.5">
                  開始日 <span style={{ color: PINK }}>*</span>
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-11 rounded-[3px] border px-4 text-[13px] font-bold"
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-[12px] font-black mb-1.5">
                  終了日 <span style={{ color: PINK }}>*</span>
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-11 rounded-[3px] border px-4 text-[13px] font-bold"
                  style={inputStyle}
                />
              </div>
            </div>

            {/* 時間帯チップ */}
            <div className="mb-5">
              <label className="block text-[12px] font-black mb-2">
                時間帯（複数選択可） <span style={{ color: PINK }}>*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ALL_SLOTS.map((s) => (
                  <label
                    key={s}
                    className="flex min-h-[58px] cursor-pointer items-center justify-between gap-2 rounded-[6px] border px-4 py-2 transition-colors"
                    style={{
                      borderColor: slots[s] ? PINK : "#555",
                      background: slots[s] ? PINK : "transparent",
                      color: slots[s] ? "#fff" : INK,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!!slots[s]}
                      onChange={(e) => setSlots((prev) => ({ ...prev, [s]: e.target.checked }))}
                      className="sr-only"
                    />
                    <span className="flex flex-col">
                      <span className="text-[13px] font-black">{SLOT_LABEL[s]}</span>
                      <span className="text-[10px] font-bold" style={{ opacity: slots[s] ? 0.82 : 0.55 }}>
                        {SLOT_TIME_RANGE[s]}
                      </span>
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ background: slots[s] ? "#fff" : "#555" }}
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-5" style={{ opacity: 0.55 }}>
                午前 06:00-12:00 / 午後 12:00-18:00 / 夜間 18:00-24:00 / 深夜 00:00-06:00
              </p>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.1em] transition-opacity hover:opacity-80 disabled:opacity-50"
              style={{ background: PINK, color: "#FFF8F6", borderColor: PINK }}
            >
              {isSubmitting ? "登録中..." : "追加する"}
            </button>
          </form>
        </div>

        {/* ── 登録済みリスト ── */}
        <div className="mb-4">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            REGISTERED
          </span>
          <h2 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(22px, 7vw, 32px)" }}>
            Your Schedule.
          </h2>
        </div>

        <div className="overflow-hidden rounded-[6px] border" style={{ borderColor: BORDER, background: "transparent" }}>
          {availabilities.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold" style={{ opacity: 0.5 }}>まだ登録がありません</p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              {availabilities.map((a) => {
                const warning = getEndDateWarning(a.endDate);
                const isEditing = editingId === a.id;
                const country = countries.find((c) => c.id === a.countryId);

                // 現在その国でアクティブなセッションがある時のみ警告バナーを出す
                const activeCountryId = activeSession?.room?.countryId;
                const isCurrentlyPlayingInCountry = activeCountryId === a.countryId;
                const shouldShowWarning = !!warning.level && isCurrentlyPlayingInCountry;

                return (
                  <div key={a.id} className="px-4 py-3.5">
                    {/* 警告 */}
                    {shouldShowWarning && warning.level && (
                      <div
                        className="rounded-[3px] border px-3 py-2 mb-2 text-[12px] font-bold"
                        style={{
                          borderColor: warning.level === "danger" ? "#c62828" : "#b8860b",
                          background: warning.level === "danger" ? "#fce4ec" : "#fff8e1",
                          color: warning.level === "danger" ? "#c62828" : "#6d4c00",
                        }}
                      >
                        {warning.message}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-black">{country?.name ?? "-"}</span>
                          {a.timeSlots.map((s) => (
                            <span
                              key={s}
                              className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
                              style={{ background: PINK, color: "#FFF8F6" }}
                            >
                              {SLOT_LABEL[s] ?? s}
                              <span className="ml-1 font-bold opacity-80">{SLOT_TIME_RANGE[s] ?? ""}</span>
                            </span>
                          ))}
                        </div>
                        <p className="mt-1 text-[12px]" style={{ opacity: 0.5 }}>
                          {formatDate(a.startDate)} 〜 {formatDate(a.endDate)}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { setEditingId(a.id); setEditEndDate(a.endDate); }}
                          className="rounded-full border px-3 py-1 text-[11px] font-black transition-colors"
                          style={{ borderColor: "#555", color: INK }}
                        >
                          終了日変更
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(a.id)}
                          className="rounded-full border px-3 py-1 text-[11px] font-black transition-colors"
                          style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
                        >
                          削除
                        </button>
                      </div>
                    </div>

                    {/* インライン編集 */}
                    {isEditing && (
                      <div className="mt-3 flex items-center gap-2">
                        <label className="text-[11px] font-black shrink-0">新しい終了日:</label>
                        <input
                          type="date"
                          value={editEndDate}
                          onChange={(e) => setEditEndDate(e.target.value)}
                          className="h-9 rounded-[3px] border px-3 text-[13px] font-bold"
                          style={inputStyle}
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateEndDate(a.id)}
                          className="rounded-full border px-3 py-1 text-[11px] font-black"
                          style={{ background: PINK, color: "#FFF8F6", borderColor: PINK }}
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEditingId(null); setEditEndDate(""); }}
                          className="rounded-full border px-3 py-1 text-[11px] font-black"
                          style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
