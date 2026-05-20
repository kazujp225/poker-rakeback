"use client";

import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, SURFACE_MUTED, SURFACE_TRANSPARENT, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { validateImageFile } from "@/lib/utils/file-validation";
import { zIsoDate } from "@/lib/validations/common";
import type { Player, PromoApplication } from "@/lib/mock-store/types";

export function Tier2Card({
  player,
  application,
  shopApprovals,
  onSubmit,
}: {
  player: Player;
  application: PromoApplication | undefined;
  shopApprovals: Array<{
    id: string;
    roomId: string;
    shopStatus: "pending" | "approved" | "rejected";
    rejectReason?: string;
  }>;
  onSubmit: (countryId: string, visitStart: string, visitEnd: string) => void;
}) {
  const { state } = useMockStore();
  const [countryId, setCountryId] = useState("c-ph");
  const [visitStart, setVisitStart] = useState("");
  const [visitEnd, setVisitEnd] = useState("");
  const [passport, setPassport] = useState<string>("");
  const [flight, setFlight] = useState<string>("");

  const hasActive = application !== undefined;
  const approvedCount = shopApprovals.filter((sa) => sa.shopStatus === "approved").length;
  const totalCount = shopApprovals.length;

  function handleFile(e: React.ChangeEvent<HTMLInputElement>, setter: (s: string) => void) {
    const file = e.target.files?.[0];
    if (!file) return;
    const result = validateImageFile(file);
    if (!result.valid) {
      toast(result.message, "danger");
      return;
    }
    setter(file.name);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!visitStart || !visitEnd || !passport || !flight) {
      toast("すべての項目を入力してください", "danger");
      return;
    }
    if (!zIsoDate.safeParse(visitStart).success || !zIsoDate.safeParse(visitEnd).success) {
      toast("日付形式が正しくありません", "danger");
      return;
    }
    if (visitEnd <= visitStart) {
      toast("終了日は開始日より後にしてください", "danger");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (visitStart < today) {
      toast("訪問予定日は今日以降を指定してください", "danger");
      return;
    }
    onSubmit(countryId, visitStart, visitEnd);
    setVisitStart("");
    setVisitEnd("");
    setPassport("");
    setFlight("");
  }

  const statusBadge = hasActive
    ? application?.adminStatus === "approved"
      ? { text: "管理者承認済", bg: "#e6f9ec", fg: "#00772f" }
      : { text: "管理者承認待ち", bg: SURFACE_MUTED, fg: INK }
    : { text: "未申込", bg: "#22262E", fg: "#999" };

  return (
    <div
      className="rounded-[6px] border px-6 py-6 mb-6"
      style={{ borderColor: BORDER, background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>STEP 2</p>
        <span
          className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
          style={{ background: statusBadge.bg, color: statusBadge.fg }}
        >
          {statusBadge.text}
        </span>
      </div>
      <h3 className="text-[18px] font-bold mb-1">プロモ申込</h3>
      <p className="text-[13px] opacity-50 mb-4">パスポート・フライトチケット画像を提出し、管理者承認と対象店舗の認証を受けます</p>

      {hasActive && application ? (
        <div className="space-y-4">
          <div className="text-[14px]">
            訪問予定: <strong>{application.visitStartDate} 〜 {application.visitEndDate}</strong>
          </div>
          <div
            className="rounded-[3px] border px-4 py-3"
            style={{
              borderColor: application.adminStatus === "approved" ? "#00772f" : SURFACE_MUTED,
              background: application.adminStatus === "approved" ? "#e6f9ec" : SURFACE_TRANSPARENT,
            }}
          >
            <p className="text-[13px]">
              管理者承認: {application.adminStatus === "approved" ? "完了" : "確認中"}　／
              店舗認証: {approvedCount}/{totalCount} 店舗
            </p>
          </div>
          <div>
            <p className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>SHOP APPROVALS</p>
            <div className="rounded-[3px] border overflow-hidden" style={{ borderColor: BORDER + "30" }}>
              {shopApprovals.map((sa) => {
                const room = state.rooms.find((r) => r.id === sa.roomId);
                const badge =
                  sa.shopStatus === "approved"
                    ? { text: "承認", bg: "#e6f9ec", fg: "#00772f" }
                    : sa.shopStatus === "pending"
                    ? { text: "認証待ち", bg: SURFACE_MUTED, fg: INK }
                    : { text: `却下${sa.rejectReason ? `（${sa.rejectReason}）` : ""}`, bg: "#fce4ec", fg: "#c62828" };
                return (
                  <div
                    key={sa.id}
                    className="flex items-center justify-between px-4 py-3 border-b last:border-b-0"
                    style={{ borderColor: BORDER + "15" }}
                  >
                    <span className="text-[14px]">{room?.name ?? sa.roomId}</span>
                    <span
                      className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
                      style={{ background: badge.bg, color: badge.fg }}
                    >
                      {badge.text}
                    </span>
                  </div>
                );
              })}
              {shopApprovals.length === 0 && (
                <div className="px-4 py-4 text-center text-[13px] opacity-50">対象店舗がありません</div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              訪問予定国 <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              value={countryId}
              onChange={(e) => setCountryId(e.target.value)}
            >
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問開始日 <span className="text-[#c62828]">*</span>
              </label>
              <input
                type="date"
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                value={visitStart}
                onChange={(e) => setVisitStart(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問終了日 <span className="text-[#c62828]">*</span>
              </label>
              <input
                type="date"
                className={inputCls}
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                value={visitEnd}
                onChange={(e) => setVisitEnd(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              パスポート顔写真 <span className="text-[#c62828]">*</span>
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: BORDER + "40", background: "transparent" }}
            >
              <input
                type="file"
                accept="image/*"
                className="text-[13px]"
                onChange={(e) => handleFile(e, setPassport)}
              />
            </div>
            <p className="text-[12px] mt-1 opacity-50">{passport ? `選択中: ${passport}` : "JPEG/PNG/WebP、最大10MB"}</p>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              フライトチケット画像 <span className="text-[#c62828]">*</span>
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: BORDER + "40", background: "transparent" }}
            >
              <input
                type="file"
                accept="image/*"
                className="text-[13px]"
                onChange={(e) => handleFile(e, setFlight)}
              />
            </div>
            <p className="text-[12px] mt-1 opacity-50">{flight ? `選択中: ${flight}` : "JPEG/PNG/WebP、最大10MB"}</p>
          </div>
          <button
            type="submit"
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
            disabled={player.registrationStage === "tier2_applied"}
          >
            プロモ申込を送信する
          </button>
        </form>
      )}
    </div>
  );
}
