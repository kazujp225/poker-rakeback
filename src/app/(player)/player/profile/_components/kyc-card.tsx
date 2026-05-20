"use client";

import { useEffect, useRef, useState } from "react";
import { INK, PINK, SURFACE_MUTED, SURFACE_TRANSPARENT, BORDER } from "@/lib/theme";
import { toast } from "@/components/ui/toaster";
import { validateImageFile } from "@/lib/utils/file-validation";
import type { KycVerification } from "@/lib/mock-store/types";
import type { KycRecord } from "@/lib/actions/kyc";

type KycStatus = {
  status: "pending" | "approved" | "rejected";
  rejectReason?: string;
};

export function KycCard({
  playerId,
  kyc,
  onMockSubmit,
}: {
  playerId: string;
  kyc: KycVerification | undefined;
  onMockSubmit: (passportFile: string, selfieFile: string) => void;
}) {
  const passportRef = useRef<HTMLInputElement>(null);
  const selfieRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dbKyc, setDbKyc] = useState<KycStatus | null>(null);

  // Fetch DB KYC status on mount
  useEffect(() => {
    import("@/lib/actions/kyc")
      .then(({ getMyKycVerification }) =>
        getMyKycVerification().then((record) => {
          if (record) {
            setDbKyc({
              status: record.status as KycStatus["status"],
              rejectReason: record.rejectReason ?? undefined,
            });
          }
        })
      )
      .catch(() => {});
  }, []);

  const effectiveStatus: KycStatus | null = dbKyc ?? (kyc ? { status: kyc.status, rejectReason: kyc.rejectReason } : null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    const passportFile = passportRef.current?.files?.[0];
    if (!passportFile) {
      toast("パスポート写真を選択してください", "danger");
      return;
    }

    const passportCheck = validateImageFile(passportFile);
    if (!passportCheck.valid) {
      toast(passportCheck.message, "danger");
      return;
    }

    const selfieFile = selfieRef.current?.files?.[0];
    if (selfieFile) {
      const selfieCheck = validateImageFile(selfieFile);
      if (!selfieCheck.valid) {
        toast(selfieCheck.message, "danger");
        return;
      }
    }

    // Try S3 upload first
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("passport", passportFile);
      if (selfieFile) formData.append("selfie", selfieFile);

      const res = await fetch("/api/kyc/upload", { method: "POST", body: formData });
      const data = await res.json();

      if (res.ok && data.success) {
        setDbKyc({ status: "pending" });
        toast("本人確認書類を提出しました。管理者の審査をお待ちください。", "success");
        if (passportRef.current) passportRef.current.value = "";
        if (selfieRef.current) selfieRef.current.value = "";
        return;
      }

      // If S3 upload fails (e.g. no AWS credentials), fall back to mock
      onMockSubmit(passportFile.name, selfieFile?.name ?? "");
    } catch {
      // S3 unavailable, fall back to mock
      onMockSubmit(passportFile.name, selfieFile?.name ?? "");
    } finally {
      setUploading(false);
      if (passportRef.current) passportRef.current.value = "";
      if (selfieRef.current) selfieRef.current.value = "";
    }
  }

  const statusBadge = effectiveStatus
    ? effectiveStatus.status === "approved"
      ? { text: "確認済", bg: "#e6f9ec", fg: "#00772f" }
      : effectiveStatus.status === "rejected"
      ? { text: "却下 — 再提出可", bg: "#fce4ec", fg: "#c62828" }
      : { text: "審査中", bg: SURFACE_MUTED, fg: INK }
    : { text: "未提出", bg: "#22262E", fg: "#999" };

  const canSubmit = !effectiveStatus || effectiveStatus.status === "rejected";

  return (
    <div
      className="rounded-[6px] border px-6 py-6 mb-6"
      style={{ borderColor: BORDER, background: "transparent" }}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>IDENTITY</p>
        <span
          className="inline-block rounded-full px-3 py-0.5 text-[10px] font-black tracking-[0.18em]"
          style={{ background: statusBadge.bg, color: statusBadge.fg }}
        >
          {statusBadge.text}
        </span>
      </div>
      <h3 className="text-[18px] font-bold mb-1">本人確認（KYC）</h3>
      <p className="text-[13px] opacity-50 mb-4">
        パスポートの顔写真ページと本人写真を提出してください。プロモ申込の前に本人確認が必要です。
      </p>

      {effectiveStatus?.status === "approved" && (
        <div className="rounded-[3px] border px-4 py-3" style={{ borderColor: "#00772f", background: "#e6f9ec" }}>
          <p className="text-[13px]" style={{ color: "#00772f" }}>
            本人確認が完了しています。プロモ申込に進めます。
          </p>
        </div>
      )}

      {effectiveStatus?.status === "pending" && (
        <div className="rounded-[3px] border px-4 py-3" style={{ borderColor: SURFACE_MUTED, background: SURFACE_TRANSPARENT }}>
          <p className="text-[13px]">管理者による審査中です。通常1〜2営業日以内に結果をお知らせします。</p>
        </div>
      )}

      {effectiveStatus?.status === "rejected" && (
        <div className="rounded-[3px] border px-4 py-3 mb-4" style={{ borderColor: "#c62828", background: "#fce4ec" }}>
          <p className="text-[13px]" style={{ color: "#c62828" }}>
            本人確認が却下されました。
            {effectiveStatus.rejectReason ? `理由: ${effectiveStatus.rejectReason}` : "書類を確認の上、再度お申込みください。"}
          </p>
        </div>
      )}

      {canSubmit && (
        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              パスポート顔写真ページ <span className="text-[#c62828]">*</span>
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: BORDER + "40", background: "transparent" }}
            >
              <input
                ref={passportRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="text-[13px]"
              />
            </div>
            <p className="text-[12px] mt-1 opacity-50">JPEG/PNG/WebP、最大10MB</p>
          </div>
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              本人写真（セルフィー）
            </label>
            <div
              className="rounded-[3px] border-2 border-dashed px-4 py-6 text-center"
              style={{ borderColor: BORDER + "40", background: "transparent" }}
            >
              <input
                ref={selfieRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="text-[13px]"
              />
            </div>
            <p className="text-[12px] mt-1 opacity-50">任意。JPEG/PNG/WebP、最大10MB</p>
          </div>
          <button
            type="submit"
            disabled={uploading}
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-40"
            style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
          >
            {uploading ? "アップロード中..." : "本人確認書類を提出する"}
          </button>
        </form>
      )}
    </div>
  );
}
