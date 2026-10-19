"use client";

import { useEffect, useState } from "react";
import { requestMyVisitExtension, type getMyVisitExtensions } from "@/lib/actions/promo-visit-extensions";
import { addDays } from "@/lib/time/zoned-date";
import { MAX_VISIT_DAYS } from "@/lib/promo/visit-schedule";
import { toast } from "@/components/ui/toaster";
import { ACCENT, BORDER, DARK, inputCls } from "@/lib/theme";

type Extension = Awaited<ReturnType<typeof getMyVisitExtensions>>[number];

export function PlayerVisitExtensionForm({ applicationId, startDate, endDate, latest, disabled, onSubmitted }: {
  applicationId: string;
  startDate: string;
  endDate: string;
  latest?: Extension;
  disabled: boolean;
  onSubmitted: () => Promise<void>;
}) {
  const [newEndDate, setNewEndDate] = useState(addDays(endDate, 1));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { setNewEndDate(addDays(endDate, 1)); }, [endDate]);
  const maximum = addDays(startDate, MAX_VISIT_DAYS);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || disabled) return;
    setSaving(true);
    try {
      const result = await requestMyVisitExtension({ applicationId, requestedEndDate: newEndDate, reason });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast("訪問予定の延長を申請しました。管理者の承認をお待ちください", "success");
      setReason("");
      await onSubmitted();
    } catch {
      toast("延長申請の結果を確認できませんでした。再読み込みしてください", "danger");
    } finally {
      setSaving(false);
    }
  }

  return <div className="mt-4 border-t pt-4" style={{ borderColor: `${BORDER}66` }}>
    <h4 className="text-[14px] font-bold">訪問予定の延長</h4>
    {latest?.status === "pending" ? <div className="mt-2 text-[12px]" role="status">
      <p className="font-bold">延長申請を確認中：{latest.requestedEndDate} まで</p>
      <p className="mt-1">承認されるまでは、現在の終了日 {endDate} が適用されます。</p>
    </div> : <>
      {latest?.status === "rejected" && <p className="mt-2 text-[12px] text-[color:var(--danger-ink)]">
        前回の延長申請は却下されました。{latest.rejectReason || "管理者へお問い合わせください。"}
      </p>}
      {maximum <= endDate ? <p className="mt-2 text-[12px]">訪問期間は最大{MAX_VISIT_DAYS}日のため、これ以上延長できません。</p> : <form onSubmit={submit} className="mt-3 space-y-3">
        <p className="text-[12px] leading-5">終了日を延長できます。開始日は変わりません。管理者が承認した後に反映されます（訪問期間は最大{MAX_VISIT_DAYS}日）。</p>
        <div>
          <label htmlFor={`visit-extension-date-${applicationId}`} className="mb-1 block text-[12px] font-bold">延長後の終了日</label>
          <input id={`visit-extension-date-${applicationId}`} type="date" required min={addDays(endDate, 1)} max={maximum}
            value={newEndDate} onChange={(event) => setNewEndDate(event.target.value)} disabled={saving || disabled} className={inputCls} />
        </div>
        <div>
          <label htmlFor={`visit-extension-reason-${applicationId}`} className="mb-1 block text-[12px] font-bold">延長理由（任意）</label>
          <textarea id={`visit-extension-reason-${applicationId}`} maxLength={500} value={reason}
            onChange={(event) => setReason(event.target.value)} disabled={saving || disabled} className={inputCls} rows={2} />
        </div>
        <button type="submit" disabled={saving || disabled || !newEndDate} className="min-h-11 rounded-full px-6 text-[13px] font-bold disabled:opacity-50" style={{ background: ACCENT, color: DARK }}>
          {saving ? "申請中..." : "延長を申請する"}
        </button>
      </form>}
    </>}
  </div>;
}
