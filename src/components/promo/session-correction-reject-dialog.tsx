"use client";

import { useTransition } from "react";
import { rejectSessionCorrectionRequest, type AdminSessionCorrectionRequest } from "@/lib/actions/sessions";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toaster";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";

export function SessionCorrectionRejectDialog({ request, onClose, onRejected }: {
  request: AdminSessionCorrectionRequest | null;
  onClose: () => void;
  onRejected: () => Promise<void>;
}) {
  const [isPending, startTransition] = useTransition();

  function reject() {
    if (!request || isPending) return;
    startTransition(async () => {
      try {
        const result = await rejectSessionCorrectionRequest(request.id);
        if (!result.success) {
          toast(result.error, "danger");
          return;
        }
        toast("稼働時間の修正申請を却下しました", "success");
        onClose();
        try {
          await onRejected();
        } catch {
          toast("却下は完了しましたが、一覧を再取得できませんでした。再試行してください", "warning");
        }
      } catch {
        toast("却下結果を確認できませんでした。一覧を再取得して確認してください", "danger");
        try {
          await onRejected();
        } catch {
          toast("一覧を再取得できませんでした。再試行してください", "warning");
        }
      }
    });
  }

  return (
    <Modal
      open={request !== null}
      onClose={() => { if (!isPending) onClose(); }}
      title="稼働時間修正申請を却下しますか？"
      closeDisabled={isPending}
      footer={<>
        <Button variant="ghost" disabled={isPending} onClick={onClose}>キャンセル</Button>
        <Button variant="danger" disabled={isPending} onClick={reject}>{isPending ? "却下中..." : "却下する"}</Button>
      </>}
    >
      {request && <div className="space-y-3 text-[13px]">
        <p className="font-bold">{request.player.screenName} / {request.room.name}</p>
        <p className="text-[12px] text-[var(--admin-text-muted)]">時刻は店舗の現地時刻です</p>
        <div>
          <p className="font-bold">現在の記録</p>
          <p>開始 {formatStoreDateTimeYmd(request.startedAt, request.roomTimezone)}</p>
          <p>終了 {formatStoreDateTimeYmd(request.currentEndedAt, request.roomTimezone)}</p>
        </div>
        <div>
          <p className="font-bold">申請内容</p>
          <p>開始 {formatStoreDateTimeYmd(request.requestedStartedAt, request.roomTimezone)}</p>
          <p>終了 {formatStoreDateTimeYmd(request.requestedEndedAt, request.roomTimezone)}</p>
        </div>
        <p className="whitespace-pre-wrap">申請理由：{request.reason}</p>
        <p>却下しても、現在の稼働記録とポイントは変更されません。</p>
      </div>}
    </Modal>
  );
}
