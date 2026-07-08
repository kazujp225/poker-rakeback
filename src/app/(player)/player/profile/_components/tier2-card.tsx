"use client";

import { useEffect, useRef, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { INK, PINK, SURFACE_MUTED, BORDER, inputCls } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { validateImageFile } from "@/lib/utils/file-validation";
import { zAlphaUpper, zIsoDate } from "@/lib/validations/common";
import type { Player, PromoApplication } from "@/lib/mock-store/types";

type DbApplication = {
  id: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: string;
  shopApprovals: Array<{
    id: string;
    roomId: string;
    shopStatus: string;
    rejectReason?: string;
  }>;
};

export function Tier2Card({
  player,
  application,
  shopApprovals,
}: {
  player: Player;
  application: PromoApplication | undefined;
  shopApprovals: Array<{
    id: string;
    roomId: string;
    shopStatus: "pending" | "approved" | "rejected";
    rejectReason?: string;
  }>;
}) {
  const { state } = useMockStore();
  const [realName, setRealName] = useState(player.realNameAlpha ?? "");
  const [countryId, setCountryId] = useState("c-ph");
  const [visitStart, setVisitStart] = useState("");
  const [visitEnd, setVisitEnd] = useState("");
  const passportRef = useRef<HTMLInputElement>(null);
  const flightRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);

  // Fetch DB application status
  const [dbApp, setDbApp] = useState<DbApplication | null>(null);
  useEffect(() => {
    fetch("/api/promo/me")
      .then((res) => res.json())
      .then((data) => { if (data?.application) setDbApp(data.application); })
      .catch(() => {});
  }, []);

  const effectiveApp = dbApp ?? (application ? {
    id: application.id,
    countryId: application.countryId,
    visitStartDate: application.visitStartDate,
    visitEndDate: application.visitEndDate,
    adminStatus: application.adminStatus,
    shopApprovals: shopApprovals.map((sa) => ({
      id: sa.id,
      roomId: sa.roomId,
      shopStatus: sa.shopStatus,
      rejectReason: sa.rejectReason,
    })),
  } : null);

  const hasActive = effectiveApp !== null;
  const approvedCount = effectiveApp?.shopApprovals.filter((sa) => sa.shopStatus === "approved").length ?? 0;
  const totalCount = effectiveApp?.shopApprovals.length ?? 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const passportFile = passportRef.current?.files?.[0];
    const flightFile = flightRef.current?.files?.[0];
    const parsedRealName = zAlphaUpper.safeParse(realName);

    if (!parsedRealName.success) {
      toast(parsedRealName.error.issues[0]?.message ?? "本名を確認してください", "danger");
      return;
    }
    if (!visitStart || !visitEnd || !passportFile || !flightFile) {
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

    for (const [label, file] of [["パスポート", passportFile], ["フライトチケット", flightFile]] as const) {
      const check = validateImageFile(file);
      if (!check.valid) {
        toast(`${label}: ${check.message}`, "danger");
        return;
      }
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("realName", parsedRealName.data);
      formData.append("countryId", countryId);
      formData.append("visitStartDate", visitStart);
      formData.append("visitEndDate", visitEnd);
      formData.append("passport", passportFile);
      formData.append("flight", flightFile);

      const res = await fetch("/api/promo/submit", { method: "POST", body: formData });
      let data: { success?: boolean; error?: string } | null = null;
      try { data = await res.json(); } catch { /* ignore */ }

      if (res.ok && data?.success) {
        setDbApp({
          id: "",
          countryId,
          visitStartDate: visitStart,
          visitEndDate: visitEnd,
          adminStatus: "pending",
          shopApprovals: [],
        });
        toast("プロモ申込を送信しました。管理者承認をお待ちください。", "success");
        return;
      }

      toast(data?.error ?? `申込失敗 (${res.status})`, "danger");
    } catch (err) {
      toast(err instanceof Error ? err.message : "通信エラー", "danger");
    } finally {
      setSubmitting(false);
    }
  }

  const statusBadge = hasActive
    ? effectiveApp?.adminStatus === "approved"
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
      <p className="text-[13px] opacity-50 mb-4">本名・パスポート画像・航空券画像を提出し、管理者承認と対象店舗の認証を受けます</p>

      {hasActive && effectiveApp ? (
        <div className="space-y-4">
          <div className="text-[14px]">
            訪問予定: <strong>{effectiveApp.visitStartDate} 〜 {effectiveApp.visitEndDate}</strong>
          </div>
          {(() => {
            const isApproved = effectiveApp.adminStatus === "approved";
            const boxBg = isApproved ? "rgba(0,119,47,0.15)" : "rgba(250,180,0,0.10)";
            const boxBorder = isApproved ? "#00772f" : "#b8860b";
            const boxFg = isApproved ? "#4ade80" : "#fbbf24";
            return (
              <div
                className="rounded-[3px] border px-4 py-3 flex items-center justify-between gap-4"
                style={{ borderColor: boxBorder, background: boxBg }}
              >
                <div>
                  <p className="text-[11px] font-black tracking-[0.14em] mb-0.5" style={{ color: boxFg }}>
                    {isApproved ? "✓ 管理者承認完了" : "⏳ 管理者審査中"}
                  </p>
                  <p className="text-[13px]" style={{ color: INK }}>
                    店舗認証: <strong>{approvedCount}/{totalCount} 店舗</strong>
                  </p>
                </div>
                <span
                  className="shrink-0 rounded-full px-3 py-1 text-[10px] font-black tracking-[0.12em]"
                  style={{ background: boxBorder, color: isApproved ? "#0B0E11" : "#0B0E11" }}
                >
                  {isApproved ? "APPROVED" : "PENDING"}
                </span>
              </div>
            );
          })()}
          {effectiveApp.shopApprovals.length > 0 && (
            <div>
              <p className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>SHOP APPROVALS</p>
              <div className="rounded-[3px] border overflow-hidden" style={{ borderColor: BORDER + "30" }}>
                {effectiveApp.shopApprovals.map((sa) => {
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
              </div>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              本名（アルファベット表記） <span className="text-[#c62828]">*</span>
            </label>
            <input
              className={inputCls}
              style={{ borderColor: "#555", background: "transparent", color: INK }}
              value={realName}
              onChange={(e) => setRealName(e.target.value.toUpperCase())}
              placeholder="TARO YAMADA"
            />
            <p className="text-[12px] mt-1 opacity-50">パスポート記載の英字と完全一致させてください</p>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              訪問予定国 <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              style={{ borderColor: "#555", background: "transparent", color: INK }}
              value={countryId}
              onChange={(e) => setCountryId(e.target.value)}
            >
              {state.countries.filter((c) => c.status === "active").map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問開始日 <span className="text-[#c62828]">*</span>
              </label>
              <input
                type="date"
                className={inputCls}
                style={{ borderColor: "#555", background: "transparent", color: INK }}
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
                style={{ borderColor: "#555", background: "transparent", color: INK }}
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
              style={{ borderColor: "#555", background: "transparent" }}
            >
              <input ref={passportRef} type="file" accept="image/jpeg,image/png,image/webp" className="text-[13px]" />
            </div>
            <p className="text-[12px] mt-1 opacity-50">JPEG/PNG/WebP、最大10MB</p>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              フライトチケット画像 <span className="text-[#c62828]">*</span>
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: "#555", background: "transparent" }}
            >
              <input ref={flightRef} type="file" accept="image/jpeg,image/png,image/webp" className="text-[13px]" />
            </div>
            <p className="text-[12px] mt-1 opacity-50">JPEG/PNG/WebP、最大10MB</p>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          >
            {submitting ? "送信中..." : "プロモ申込を送信する"}
          </button>
        </form>
      )}
    </div>
  );
}
