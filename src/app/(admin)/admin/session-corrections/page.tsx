"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  approveSessionCorrectionRequest,
  getPendingSessionCorrectionRequests,
  type AdminSessionCorrectionRequest,
} from "@/lib/actions/sessions";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SessionCorrectionRejectDialog } from "@/components/promo/session-correction-reject-dialog";
import { SessionCorrectionBulkDialog, type SessionCorrectionBulkTarget } from "@/components/promo/session-correction-bulk-dialog";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";

function formatDuration(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}時間${minutes}分`;
}

function formatDifference(minutes: number) {
  if (minutes === 0) return "変更なし";
  const sign = minutes > 0 ? "+" : "-";
  return `${sign}${formatDuration(Math.abs(minutes))}`;
}

function DifferenceText({ minutes }: { minutes: number }) {
  const color =
    minutes > 0
      ? "text-[color:var(--tone-warning-ink)]"
      : minutes < 0
        ? "text-[color:var(--info-ink)]"
        : "text-[color:var(--ink-3)]";
  return <span className={`font-bold tabular-nums ${color}`}>{formatDifference(minutes)}</span>;
}

export default function AdminSessionCorrectionsPage() {
  const [requests, setRequests] = useState<AdminSessionCorrectionRequest[]>([]);
  const [approveTarget, setApproveTarget] =
    useState<AdminSessionCorrectionRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminSessionCorrectionRequest | null>(null);
  const [bulkTarget, setBulkTarget] = useState<SessionCorrectionBulkTarget | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [manualAdjustmentTarget, setManualAdjustmentTarget] =
    useState<AdminSessionCorrectionRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await getPendingSessionCorrectionRequests();
      setRequests(rows);
      const ids = new Set(rows.map((request) => request.id));
      setSelected((previous) => new Set([...previous].filter((id) => ids.has(id))));
      setLoadError(null);
    } catch {
      setLoadError("稼働時間修正申請の読み込みに失敗しました。表示内容は最後に取得できた状態です。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const initialLoading = loading && requests.length === 0 && loadError === null;
  const selectedRequests = requests.filter((request) => selected.has(request.id));
  const allChecked = requests.length > 0 && requests.slice(0, MAX_BULK_APPROVAL).every((request) => selected.has(request.id));
  const selectionDisabled = isPending || loading || loadError !== null;

  function toggleSelected(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BULK_APPROVAL) next.add(id);
      return next;
    });
  }

  function handleApprove() {
    if (!approveTarget) return;

    startTransition(async () => {
      const result = await approveSessionCorrectionRequest(approveTarget.id);
      if (!result.success) {
        if (result.error.includes("プロモミッション進捗があるため")) {
          setApproveTarget(null);
          setManualAdjustmentTarget(approveTarget);
          return;
        }
        toast(result.error, "danger");
        return;
      }

      toast("稼働時間の修正申請を承認しました", "success");
      setApproveTarget(null);
      await loadRequests();
    });
  }

  function handleManualApprove() {
    if (!manualAdjustmentTarget) return;

    startTransition(async () => {
      const result = await approveSessionCorrectionRequest(manualAdjustmentTarget.id, {
        skipAutoRecalculation: true,
      });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast("時刻修正を承認しました。ポイントは自動変更していません。", "success");
      setManualAdjustmentTarget(null);
      await loadRequests();
    });
  }

  return (
    <PageContainer className="max-sm:[&_.data-table-shell+div_select]:h-11 max-sm:[&_.data-table-shell+div_button]:h-11">
      <PageHeader
        title="稼働時間修正申請"
        description="プレイヤーから届いた開始・休憩・終了時刻の修正申請を確認し、承認・却下します"
      />

      {loadError && (
        <div
          role="alert"
          className="mb-4 flex flex-col gap-3 rounded-[3px] border border-[color:var(--danger-ink)] bg-[color:var(--tone-danger-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">{loadError}</p>
          <Button
            size="sm"
            className="min-h-11"
            variant="secondary"
            disabled={loading}
            onClick={() => void loadRequests()}
          >
            {loading ? "再取得中..." : "再試行"}
          </Button>
        </div>
      )}

      <SectionHeader
        title="修正申請キュー"
        description="現在の記録と申請内容の差分を確認します"
      />
      <div
        data-ui="operations-toolbar"
        className="mb-3 flex flex-wrap items-center justify-between gap-3 border-y border-[color:var(--line-strong)] bg-[color:var(--surface-1)] px-3 py-2.5"
      >
        <StatusTag tone={requests.length > 0 ? "warning" : "success"}>
          {`承認待ち ${requests.length}件`}
        </StatusTag>
        <span className="text-phrase text-[12px] text-[var(--admin-text-muted)]">
          申請理由と稼働時間差を確認して承認してください
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-[color:var(--line)] p-3">
        <span className="text-[13px]" role="status">{selectedRequests.length > 0 ? `${selectedRequests.length}件を選択中` : `チェックを入れると、まとめて承認・却下できます（1回${MAX_BULK_APPROVAL}件まで）。`}</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={selectionDisabled || selectedRequests.length === 0} onClick={() => setBulkTarget({ requests: selectedRequests, decision: "approved" })}>まとめて承認</Button>
          <Button size="sm" variant="danger" disabled={selectionDisabled || selectedRequests.length === 0} onClick={() => setBulkTarget({ requests: selectedRequests, decision: "rejected" })}>まとめて却下</Button>
          {selectedRequests.length > 0 && <Button size="sm" variant="ghost" disabled={selectionDisabled} onClick={() => setSelected(new Set())}>選択解除</Button>}
        </div>
      </div>

      <div data-ui="operations-table" className="min-w-0">
        {initialLoading ? (
          <p className="py-10 text-center text-[13px] text-[var(--admin-text-muted)]">
            読み込み中...
          </p>
        ) : (
          // min-width:100% でコンテナ内に収まるため横スクロール領域(role=region)にはしない。
          <DataTable paginated stickyActions className="session-correction-table">
            <THead>
              <TR>
                <TH className="w-11"><input type="checkbox" aria-label="稼働時間修正申請を選択（最大25件）" checked={allChecked}
                  disabled={selectionDisabled || requests.length === 0}
                  onChange={() => setSelected(allChecked ? new Set() : new Set(requests.slice(0, MAX_BULK_APPROVAL).map((request) => request.id)))} /></TH>
                <TH>プレイヤー</TH>
                <TH>店舗・テーブル</TH>
                <TH column="datetime">現在の記録<span className="block text-[10px] font-normal text-[var(--admin-text-muted)]">店舗の現地時刻</span></TH>
                <TH column="datetime">申請内容<span className="block text-[10px] font-normal text-[var(--admin-text-muted)]">店舗の現地時刻</span></TH>
                <TH>稼働時間差</TH>
                <TH column="wide">申請理由・日時<span className="block text-[10px] font-normal text-[var(--admin-text-muted)]">店舗の現地時刻</span></TH>
                <TH>ステータス</TH>
                <TH className="text-right min-w-[180px]">操作</TH>
              </TR>
            </THead>
            <TBody>
              {requests.length === 0 && (
                <EmptyRow colSpan={9}>承認待ちの稼働時間修正申請はありません</EmptyRow>
              )}
              {requests.map((request) => (
                <TR key={request.id}>
                  <TD><input type="checkbox" aria-label={`${request.player.screenName}の稼働時間修正申請を選択`} checked={selected.has(request.id)}
                    disabled={selectionDisabled || (selectedRequests.length >= MAX_BULK_APPROVAL && !selected.has(request.id))}
                    onChange={() => toggleSelected(request.id)} /></TD>
                  <TD>
                    <div className="font-bold text-[color:var(--ink-1)]">{request.player.screenName}</div>
                    <div className="text-[11px] text-[var(--admin-text-muted)]">
                      {request.player.realNameAlpha || "-"} / {request.player.email}
                    </div>
                  </TD>
                  <TD>
                    <div className="font-bold text-[color:var(--ink-1)]">{request.room.name}</div>
                    <div className="text-[11px] text-[var(--admin-text-muted)]">
                      {request.table?.name ?? "テーブル未設定"}
                      {request.seatNo ? ` / 席 #${request.seatNo}` : ""}
                      {request.rateLabel ? ` / ${request.rateLabel}` : ""}
                    </div>
                  </TD>
                  <TD>
                    <div className="whitespace-nowrap">開始 {formatStoreDateTimeYmd(request.startedAt, request.roomTimezone)}</div>
                    <div className="mt-1 whitespace-nowrap">
                      終了 {formatStoreDateTimeYmd(request.currentEndedAt, request.roomTimezone)}
                    </div>
                    <div className="mt-1 font-bold tabular-nums text-[color:var(--ink-1)]">
                      稼働 {formatDuration(request.currentPlayMinutes)}
                    </div>
                  </TD>
                  <TD>
                    <div className="whitespace-nowrap font-bold text-[color:var(--tone-warning-ink)]">
                      開始 {formatStoreDateTimeYmd(request.requestedStartedAt, request.roomTimezone)}
                    </div>
                    <div className="mt-1 whitespace-nowrap font-bold text-[color:var(--tone-warning-ink)]">
                      終了 {formatStoreDateTimeYmd(request.requestedEndedAt, request.roomTimezone)}
                    </div>
                    <div className="mt-1 font-bold tabular-nums text-[color:var(--ink-1)]">
                      稼働 {formatDuration(request.requestedPlayMinutes)}
                    </div>
                  </TD>
                  <TD className="whitespace-nowrap">
                    <DifferenceText minutes={request.playMinutesDifference} />
                  </TD>
                  <TD>
                    <p className="max-w-[280px] whitespace-pre-wrap text-[color:var(--ink-1)]">
                      {request.reason}
                    </p>
                    <div className="mt-1 whitespace-nowrap text-[11px] text-[var(--admin-text-muted)]">
                      {formatStoreDateTimeYmd(request.requestedAt, request.roomTimezone)}
                    </div>
                  </TD>
                  <TD><StatusTag tone="warning">承認待ち</StatusTag></TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-2">
                    <Button className="min-h-11" size="sm" disabled={isPending || loading} onClick={() => setApproveTarget(request)}>
                      内容を確認して承認
                    </Button>
                    <Button variant="danger" className="min-h-11" size="sm" disabled={isPending || loading} onClick={() => setRejectTarget(request)}>
                      却下
                    </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
        )}
        </div>

      <SessionCorrectionRejectDialog request={rejectTarget} onClose={() => setRejectTarget(null)} onRejected={loadRequests} />
      <SessionCorrectionBulkDialog target={bulkTarget} onClose={() => setBulkTarget(null)} onReviewed={loadRequests} />

      <Modal
        open={approveTarget !== null}
        onClose={() => {
          if (!isPending) setApproveTarget(null);
        }}
        title="稼働時間修正申請を承認"
        maxWidth="max-w-2xl"
        closeDisabled={isPending}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={isPending}
              onClick={() => setApproveTarget(null)}
            >
              キャンセル
            </Button>
            <Button disabled={isPending} onClick={handleApprove}>
              {isPending ? "承認処理中..." : "この内容で承認"}
            </Button>
          </>
        }
      >
        {approveTarget && (
          <div className="space-y-5 pb-3">
            <div className="rounded-[3px] border border-[color:var(--surface-5)] p-4">
              <div className="font-bold text-[color:var(--ink-1)]">
                {approveTarget.player.screenName}
              </div>
              <div className="mt-1 text-[12px]">
                {approveTarget.room.name} / {approveTarget.table?.name ?? "テーブル未設定"}
                {approveTarget.seatNo ? ` / 席 #${approveTarget.seatNo}` : ""}
              </div>
              <Link
                href={`/admin/players/${approveTarget.player.id}`}
                className="mt-2 inline-block text-[12px] font-bold text-[color:var(--info-ink)] hover:underline"
              >
                プレイヤー詳細を見る →
              </Link>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[3px] border border-[color:var(--surface-5)] p-4">
                <div className="text-[11px] font-bold text-[var(--admin-text-muted)]">現在の記録</div>
                <div className="mt-2 text-[color:var(--ink-1)]">
                  開始 {formatStoreDateTimeYmd(approveTarget.startedAt, approveTarget.roomTimezone)}
                </div>
                <div className="mt-2 text-[color:var(--ink-1)]">
                  終了 {formatStoreDateTimeYmd(approveTarget.currentEndedAt, approveTarget.roomTimezone)}
                </div>
                <div className="mt-2 text-lg font-bold tabular-nums text-[color:var(--ink-1)]">
                  稼働 {formatDuration(approveTarget.currentPlayMinutes)}
                </div>
                <div className="text-[12px]">
                  休憩 {formatDuration(approveTarget.currentBreakMinutes)}
                </div>
              </div>
              <div className="rounded-[8px] border border-[color:var(--accent)] bg-[color:color-mix(in_srgb,var(--accent)_4%,transparent)] p-4">
                <div className="text-[11px] font-bold text-[var(--admin-accent-text)]">承認後</div>
                <div className="mt-2 font-bold text-[color:var(--tone-warning-ink)]">
                  開始 {formatStoreDateTimeYmd(approveTarget.requestedStartedAt, approveTarget.roomTimezone)}
                </div>
                <div className="mt-2 font-bold text-[color:var(--tone-warning-ink)]">
                  終了 {formatStoreDateTimeYmd(approveTarget.requestedEndedAt, approveTarget.roomTimezone)}
                </div>
                <div className="mt-2 text-lg font-bold tabular-nums text-[color:var(--ink-1)]">
                  稼働 {formatDuration(approveTarget.requestedPlayMinutes)}
                </div>
                <div className="text-[12px]">
                  休憩 {formatDuration(approveTarget.requestedBreakMinutes)}
                </div>
              </div>
            </div>

            <p className="-mt-3 text-[11px] text-[var(--admin-text-muted)]">時刻は店舗の現地時刻です</p>

            <div className="rounded-[3px] bg-[color:var(--surface-4)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-bold text-[color:var(--ink-3)]">稼働時間の差</span>
                <DifferenceText minutes={approveTarget.playMinutesDifference} />
              </div>
              <div className="mt-3 border-t border-[color:var(--surface-5)] pt-3">
                <div className="text-[11px] font-bold text-[var(--admin-text-muted)]">申請理由</div>
                <p className="mt-1 whitespace-pre-wrap text-[color:var(--ink-1)]">
                  {approveTarget.reason}
                </p>
              </div>
            </div>

            <p className="text-[12px] leading-5 text-[color:var(--ink-3)]">
              承認するとセッションの開始時刻・休憩時間・終了時刻を更新し、未確定ポイントを再計算します。
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={manualAdjustmentTarget !== null}
        onClose={() => {
          if (!isPending) setManualAdjustmentTarget(null);
        }}
        title="個別調整が必要です"
        maxWidth="max-w-lg"
        closeDisabled={isPending}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={isPending}
              onClick={() => setManualAdjustmentTarget(null)}
            >
              閉じる
            </Button>
            {manualAdjustmentTarget && (
              <Button disabled={isPending} onClick={handleManualApprove}>
                {isPending ? "承認処理中..." : "時刻のみ承認する"}
              </Button>
            )}
          </>
        }
      >
        {manualAdjustmentTarget && (
          <div className="space-y-4 pb-3">
            <div className="rounded-[3px] border border-[color:var(--tone-warning-ink)]/40 bg-[color:var(--tone-warning-ink)]/10 p-4">
              <p className="font-bold text-[color:var(--tone-warning-ink)]">プロモミッションの進捗を保護するため、自動再計算を停止しました。</p>
              <p className="mt-2 text-[12px] leading-5 text-[color:var(--ink-2)]">
                この操作では、セッション時刻・ポイント・プロモ進捗のいずれも変更されていません。
              </p>
            </div>

            <div className="rounded-[3px] border border-[color:var(--surface-5)] p-4 text-[13px]">
              <div className="font-bold text-[color:var(--ink-1)]">
                {manualAdjustmentTarget.player.screenName}
              </div>
              <div className="mt-1 text-[color:var(--ink-3)]">{manualAdjustmentTarget.room.name}</div>
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-[color:var(--line)] pt-3">
                <span className="text-[color:var(--ink-3)]">申請された稼働時間差</span>
                <DifferenceText minutes={manualAdjustmentTarget.playMinutesDifference} />
              </div>
            </div>

            <p className="text-[12px] leading-5 text-[color:var(--ink-3)]">
              「時刻のみ承認する」では、セッション時刻は申請内容へ更新しますが、ポイントとプロモ進捗は一切変更しません。必要なポイント調整はプレイヤー詳細から行ってください。
            </p>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
