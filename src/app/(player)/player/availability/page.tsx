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
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";

// ─── 定数 ───────────────────────────────────────────────────────────────────

const SLOT_LABEL: Record<string, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
  night: "深夜",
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

// ─── メインページ ────────────────────────────────────────────────────────────

export default function AvailabilityPage() {
  const { data: sessionData, status } = useSession();

  const [countries, setCountries] = useState<Country[]>([]);
  const [availabilities, setAvailabilities] = useState<PlayerAvailability[]>([]);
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
    const [cs, avs, activeSess] = await Promise.all([
      getActiveCountries(),
      getMyAvailabilities(playerId),
      import("@/lib/actions/sessions").then(({ getActiveSessionWithDetails }) =>
        getActiveSessionWithDetails(playerId)
      ),
    ]);
    setCountries(cs);
    setAvailabilities(avs);
    setActiveSession(activeSess);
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
            訪問予定の日程と時間帯を登録。終了日から1週間の猶予期間があります。
          </p>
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
              <div className="flex flex-wrap gap-2">
                {ALL_SLOTS.map((s) => (
                  <label
                    key={s}
                    className="inline-flex items-center gap-1.5 rounded-full border px-4 h-10 cursor-pointer transition-colors"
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
                    <span className="text-[12px] font-black">{SLOT_LABEL[s]}</span>
                  </label>
                ))}
              </div>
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

                // 過去の予定の場合、現在その国でアクティブなセッションがある時のみ警告バナーを出す
                const days = daysUntil(a.endDate);
                const isPast = days < 0;
                let shouldShowWarning = !!warning.level;
                if (isPast && warning.level) {
                  const activeCountryId = activeSession?.room?.countryId;
                  const isCurrentlyPlayingInCountry = activeCountryId === a.countryId;
                  if (!isCurrentlyPlayingInCountry) {
                    shouldShowWarning = false;
                  }
                }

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
