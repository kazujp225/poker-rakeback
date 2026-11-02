"use client";

import { useTransition } from "react";
import type { AdminSessionCorrectionRequest } from "@/lib/actions/sessions";
import { reviewSessionCorrectionRequests, type SessionCorrectionDecision } from "@/lib/actions/session-correction-review";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";

export type SessionCorrectionBulkTarget = {
  requests: AdminSessionCorrectionRequest[];
  decision: SessionCorrectionDecision;
};

export function SessionCorrectionBulkDialog({ target, onClose, onReviewed }: {
  target: SessionCorrectionBulkTarget | null;
  onClose: () => void;
  onReviewed: () => Promise<void>;
}) {
  const [isPending, startTransition] = useTransition();
  const label = target?.decision === "rejected" ? "却下" : "承認";

  function submit() {
    if (!target || target.requests.length === 0 || isPending) return;
    startTransition(async () => {
      try {
        const result = await reviewSessionCorrectionRequests(target.requests.map((request) => request.id), target.decision);
        if (result.processedIds.length > 0) toast(`${result.processedIds.length}件を${label}しました`, "success");
        if (result.failed.length > 0) toast(`${result.failed.length}件を${label}できませんでした：${result.failed[0].error}`, "danger");
        onClose();
      } catch {
        toast(`${label}結果を確認できませんでした。一覧を再取得して確認してください`, "danger");
      } finally {
        try {
          await onReviewed();
        } catch {
          toast("一覧を再取得できませんでした。再試行してください", "warning");
        }
      }
    });
  }

  return <Modal
    open={target !== null}
    onClose={() => { if (!isPending) onClose(); }}
    title={`選択した稼働時間修正申請を${label}しますか？`}
    closeDisabled={isPending}
    maxWidth="max-w-2xl"
    footer={<>
      <Button variant="ghost" disabled={isPending} onClick={onClose}>キャンセル</Button>
      <Button variant={target?.decision === "rejected" ? "danger" : "primary"} disabled={isPending} onClick={submit}>
        {isPending ? `${label}中...` : `まとめて${label}する`}
      </Button>
    </>}
  >
    {target && <div className="space-y-4 text-[13px]">
      <p className="font-bold">選択した申請：{target.requests.length}件</p>
      <p className="text-[12px] text-[var(--admin-text-muted)]">時刻は店舗の現地時刻です</p>
      <ul className="max-h-80 space-y-3 overflow-y-auto">
        {target.requests.map((request) => <li key={request.id} className="rounded-[3px] border border-[color:var(--line)] p-3">
          <p className="font-bold">{request.player.screenName} / {request.room.name}</p>
          <p>申請：{formatStoreDateTimeYmd(request.requestedStartedAt, request.roomTimezone)} 〜 {formatStoreDateTimeYmd(request.requestedEndedAt, request.roomTimezone)}</p>
          <p>稼働 {request.currentPlayMinutes}分 → {request.requestedPlayMinutes}分</p>
          <p className="whitespace-pre-wrap">申請理由：{request.reason}</p>
        </li>)}
      </ul>
      <p>{target.decision === "rejected"
        ? "却下しても、現在の稼働記録とポイントは変更されません。"
        : "承認すると稼働記録とポイントを再計算します。個別調整が必要な申請は承認せず、確認待ちとして残します。"}</p>
    </div>}
  </Modal>;
}
