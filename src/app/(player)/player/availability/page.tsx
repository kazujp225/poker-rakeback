"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { DARK, INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { getCountryById, formatJstDate } from "@/lib/mock-store/selectors";
import type { Availability, TimeSlot } from "@/lib/mock-store/types";

const SLOT_LABEL: Record<TimeSlot, string> = {
  morning: "午前",
  afternoon: "午後",
  evening: "夜間",
  night: "深夜",
};

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (24 * 3600 * 1000));
}

function getEndDateWarning(endDate: string): { level: "danger" | "warning" | null; message: string } {
  const days = daysUntil(endDate);
  if (days < -7) {
    return { level: "danger", message: `終了日から${Math.abs(days)}日経過 — プロモ終了済み。延長する場合は終了日を変更してください` };
  }
  if (days < 0) {
    return { level: "warning", message: `終了日から${Math.abs(days)}日経過（猶予あと${7 + days}日）— 終了日を延長しない場合、${7 + days}日後にプロモが終了します` };
  }
  if (days <= 7) {
    return { level: "warning", message: `終了日まであと${days}日 — 延長する場合は終了日を変更してください` };
  }
  return { level: null, message: "" };
}

export default function AvailabilityPage() {
  const { state, setState } = useMockStore();
  const { auth } = state;
  const [countryId, setCountryId] = useState("c-ph");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [slots, setSlots] = useState<Record<TimeSlot, boolean>>({ morning: false, afternoon: false, evening: true, night: false });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEndDate, setEditEndDate] = useState("");

  if (auth.role !== "player") {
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
  const playerId = auth.playerId;
  const mine = state.availabilities
    .filter((a) => a.playerId === playerId)
    .sort((a, b) => (a.endDate > b.endDate ? -1 : 1));

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!startDate || !endDate) {
      toast("日付を入力してください", "danger");
      return;
    }
    if (endDate <= startDate) {
      toast("終了日は開始日より後にしてください", "danger");
      return;
    }
    const selected = (Object.keys(slots) as TimeSlot[]).filter((k) => slots[k]);
    if (selected.length === 0) {
      toast("時間帯を1つ以上選択してください", "danger");
      return;
    }
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      availabilities: [
        ...prev.availabilities,
        ...selected.map((slot) => ({
          id: `av-${nanoid(8)}`,
          playerId,
          countryId,
          startDate,
          endDate,
          timeSlot: slot,
          createdAt: now,
        })),
      ],
    }));
    setStartDate("");
    setEndDate("");
    toast("稼働可能日を登録しました", "success");
  }

  function remove(id: string) {
    setState((prev) => ({ ...prev, availabilities: prev.availabilities.filter((a) => a.id !== id) }));
    toast("削除しました", "info");
  }

  function updateEndDate(id: string) {
    if (!editEndDate) {
      toast("新しい終了日を入力してください", "danger");
      return;
    }
    setState((prev) => ({
      ...prev,
      availabilities: prev.availabilities.map((a) =>
        a.id === id ? { ...a, endDate: editEndDate } : a
      ),
    }));
    setEditingId(null);
    setEditEndDate("");
    toast("終了日を更新しました", "success");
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
            SCHEDULE
          </span>
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}>
            Availability.
          </h1>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            訪問予定の日程と時間帯を登録。終了日から1週間の猶予期間があります。
          </p>
        </div>

        {/* Form Card */}
        <div className="mb-8 rounded-[6px] border p-5" style={{ borderColor: BORDER, background: "transparent" }}>
          <div className="text-[10px] font-black tracking-[0.18em] mb-4" style={{ color: PINK }}>
            NEW ENTRY
          </div>
          <form onSubmit={add}>
            <div className="mb-4">
              <label className="block text-[12px] font-black mb-1.5">
                訪問国 <span style={{ color: PINK }}>*</span>
              </label>
              <select
                value={countryId}
                onChange={(e) => setCountryId(e.target.value)}
                className="w-full h-11 rounded-[3px] border px-4 text-[13px] font-bold appearance-none"
                style={{ borderColor: "#555", background: "#0B0E11", color: INK }}
              >
                {state.countries.filter((c) => c.status === "active").map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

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
                  style={{ borderColor: "#555", background: "#0B0E11", color: INK }}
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
                  style={{ borderColor: "#555", background: "#0B0E11", color: INK }}
                />
              </div>
            </div>

            <div className="mb-5">
              <label className="block text-[12px] font-black mb-2">
                時間帯（複数選択可） <span style={{ color: PINK }}>*</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SLOT_LABEL) as TimeSlot[]).map((s) => (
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
                      checked={slots[s]}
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
              className="inline-flex h-11 items-center justify-center rounded-full border px-6 text-[12px] font-black tracking-[0.1em] transition-colors"
              style={{ background: DARK, color: "#FFF8F6", borderColor: BORDER }}
            >
              追加する
            </button>
          </form>
        </div>

        {/* Availability List */}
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
          {mine.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-bold" style={{ opacity: 0.5 }}>まだ登録がありません</p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              {mine.map((a) => (
                <AvailabilityRow
                  key={a.id}
                  availability={a}
                  countryName={getCountryById(state, a.countryId)?.name ?? "-"}
                  isEditing={editingId === a.id}
                  editEndDate={editEndDate}
                  onStartEdit={() => { setEditingId(a.id); setEditEndDate(a.endDate); }}
                  onCancelEdit={() => { setEditingId(null); setEditEndDate(""); }}
                  onChangeEndDate={setEditEndDate}
                  onSaveEndDate={() => updateEndDate(a.id)}
                  onRemove={() => remove(a.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AvailabilityRow({
  availability: a,
  countryName,
  isEditing,
  editEndDate,
  onStartEdit,
  onCancelEdit,
  onChangeEndDate,
  onSaveEndDate,
  onRemove,
}: {
  availability: Availability;
  countryName: string;
  isEditing: boolean;
  editEndDate: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onChangeEndDate: (v: string) => void;
  onSaveEndDate: () => void;
  onRemove: () => void;
}) {
  const warning = getEndDateWarning(a.endDate);

  return (
    <div className="px-4 py-3.5">
      {/* Warning alert */}
      {warning.level && (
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
            <span className="text-[13px] font-black">{countryName}</span>
            <span
              className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.08em]"
              style={{ background: PINK, color: "#FFF8F6" }}
            >
              {SLOT_LABEL[a.timeSlot]}
            </span>
          </div>
          <p className="mt-1 text-[12px]" style={{ opacity: 0.5 }}>
            {formatJstDate(a.startDate)} 〜 {formatJstDate(a.endDate)}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onStartEdit}
            className="rounded-full border px-3 py-1 text-[11px] font-black transition-colors"
            style={{ borderColor: "#555", color: INK }}
          >
            終了日変更
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="rounded-full border px-3 py-1 text-[11px] font-black transition-colors"
            style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
          >
            削除
          </button>
        </div>
      </div>

      {/* Edit end date inline */}
      {isEditing && (
        <div className="mt-3 flex items-center gap-2">
          <label className="text-[11px] font-black shrink-0">新しい終了日:</label>
          <input
            type="date"
            value={editEndDate}
            onChange={(e) => onChangeEndDate(e.target.value)}
            className="h-9 rounded-[3px] border px-3 text-[13px] font-bold"
            style={{ borderColor: "#555", background: "#0B0E11", color: INK }}
          />
          <button
            type="button"
            onClick={onSaveEndDate}
            className="rounded-full border px-3 py-1 text-[11px] font-black"
            style={{ background: PINK, color: "#FFF8F6", borderColor: PINK }}
          >
            保存
          </button>
          <button
            type="button"
            onClick={onCancelEdit}
            className="rounded-full border px-3 py-1 text-[11px] font-black"
            style={{ borderColor: "rgba(255,255,255,0.05)", color: INK }}
          >
            取消
          </button>
        </div>
      )}
    </div>
  );
}
