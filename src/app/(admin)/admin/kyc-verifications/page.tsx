"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DocumentPreviewModal,
  type PromoDocumentPreview,
} from "@/components/promo/document-preview";
import { Button } from "@/components/ui/button";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import { formatJst, formatJstDate } from "@/lib/time/format";

type FilterKey = "pending" | "approved" | "rejected" | "all";

type KycRow = {
  id: string;
  passportImageKey: string | null;
  selfieImageKey: string | null;
  status: "pending" | "approved" | "rejected";
  rejectReason: string | null;
  createdAt: string;
  player: {
    screenName: string;
    realNameAlpha: string;
    email: string;
    dateOfBirth: string | null;
  };
};

export default function AdminKycVerificationsPage() {
  const [rows, setRows] = useState<KycRow[]>([]);
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const reviewLock = useRef(false);
  const fetchVersion = useRef(0);
  const [approveTarget, setApproveTarget] = useState<KycRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<KycRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [documentPreview, setDocumentPreview] = useState<PromoDocumentPreview | null>(null);
  const [loadingDocumentKey, setLoadingDocumentKey] = useState<string | null>(null);

  const fetchRows = useCallback(async () => {
    const version = ++fetchVersion.current;
    setLoading(true);
    try {
      const records: KycRow[] = [];
      let cursor: string | null = null;
      const seen = new Set<string>();
      do {
        const query = new URLSearchParams({ pageSize: "100" });
        if (cursor) query.set("cursor", cursor);
        const response = await fetch(`/api/kyc/list?${query}`, { cache: "no-store" });
        if (!response.ok) throw new Error("kyc list request failed");
        const data = await response.json();
        if (!Array.isArray(data?.records)) throw new Error("invalid kyc list response");
        records.push(...data.records);
        cursor = data.nextCursor ?? null;
        if (cursor && (typeof cursor !== "string" || seen.has(cursor))) throw new Error("invalid kyc cursor");
        if (cursor) seen.add(cursor);
        if (version !== fetchVersion.current) return;
      } while (cursor);
      setRows(records);
      setLoadError(null);
    } catch {
      if (version === fetchVersion.current) setLoadError("本人確認申請の読み込みに失敗しました。");
    } finally {
      if (version === fetchVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRows();
    return () => { fetchVersion.current++; };
  }, [fetchRows]);

  async function review(path: "/api/kyc/approve" | "/api/kyc/reject", row: KycRow, reason?: string) {
    if (reviewLock.current) return;
    reviewLock.current = true;
    setReviewingId(row.id);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kycId: row.id, reason }),
      });
      const data = await response.json();
      if (!response.ok || data.success !== true) {
        toast(data.error ?? "審査処理に失敗しました", "danger");
        if (response.status === 409 || data.reviewCommitted === true) {
          setApproveTarget(null);
          setRejectTarget(null);
          if (data.reviewCommitted === true) setFilter(row.status === "pending" ? (path.endsWith("approve") ? "approved" : "rejected") : row.status);
          await fetchRows();
        }
        return;
      }
      toast(row.status !== "pending" ? "本人確認画像を削除しました" : path.endsWith("approve") ? "本人確認を承認しました" : "本人確認を却下しました", "success");
      setApproveTarget(null);
      setRejectTarget(null);
      setRejectReason("");
      await fetchRows();
    } catch {
      toast("通信に失敗しました。もう一度お試しください。", "danger");
    } finally {
      reviewLock.current = false;
      setReviewingId(null);
    }
  }

  async function previewDocument(row: KycRow, label: string, key: string) {
    if (loadingDocumentKey) return;
    setLoadingDocumentKey(key);
    try {
      const response = await fetch(`/api/kyc/image?key=${encodeURIComponent(key)}`);
      const data = await response.json();
      if (!response.ok || !data.url) {
        toast(data.error ?? "画像の読み込みに失敗しました", "danger");
        return;
      }
      setDocumentPreview({ label, url: data.url, playerName: row.player.screenName });
    } catch {
      toast("画像の読み込みに失敗しました", "danger");
    } finally {
      setLoadingDocumentKey(null);
    }
  }

  const filtered = rows.filter((row) => filter === "all" || row.status === filter);
  const initialLoading = loading && rows.length === 0 && !loadError;

  return (
    <PageContainer>
      <PageHeader
        title="本人確認"
        description="提出されたパスポートと本人写真を確認し、本人確認申請を審査します"
      />

      {loadError && (
        <div role="alert" className="mb-4 flex flex-col gap-3 rounded-[3px] border border-[color:var(--tone-danger-line)] bg-[color:var(--tone-danger-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">{loadError}</p>
          <Button size="sm" variant="secondary" disabled={loading} onClick={() => void fetchRows()}>
            {loading ? "再取得中..." : "再試行"}
          </Button>
        </div>
      )}

      <SectionHeader title="本人確認審査キュー" description={loadError ? undefined : loading ? "読み込み中..." : `${filtered.length.toLocaleString()}件を表示中`} />
      <div data-ui="operations-toolbar" className="mb-3 flex flex-wrap items-center justify-between gap-3 border-y border-[color:var(--line)] bg-[color:var(--surface-1)] px-3 py-2.5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="本人確認の状態で絞り込み">
          {(["pending", "approved", "rejected", "all"] as FilterKey[]).map((key) => (
            <Button
              key={key}
              size="sm"
              className="min-h-11"
              aria-pressed={filter === key}
              variant={filter === key ? "primary" : "secondary"}
              onClick={() => setFilter(key)}
            >
              {key === "pending" && "承認待ち"}
              {key === "approved" && "承認済"}
              {key === "rejected" && "却下"}
              {key === "all" && "全件"}
            </Button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--admin-text-muted)]">書類を確認してから承認してください</span>
      </div>

      <div data-ui="operations-table" className="min-w-0">
        {initialLoading ? (
          <p className="py-8 text-center text-[13px] text-[var(--admin-text-muted)]">読み込み中...</p>
        ) : !loadError || rows.length > 0 ? (
          <DataTable paginated stickyActions>
            <THead>
              <TR>
                <TH>プレイヤー</TH>
                <TH>本名</TH>
                <TH>生年月日</TH>
                <TH column="wide">提出書類</TH>
                <TH>ステータス</TH>
                <TH>申請日時</TH>
                <TH className="text-right">操作</TH>
              </TR>
            </THead>
            <TBody>
              {filtered.length === 0 && <EmptyRow colSpan={7}>該当する本人確認申請がありません</EmptyRow>}
              {filtered.map((row) => {
                const isReviewing = reviewingId === row.id;
                const selfieImageKey = row.selfieImageKey;
                return (
                  <TR key={row.id}>
                    <TD>
                      <div className="font-bold text-[color:var(--ink-1)]">{row.player.screenName}</div>
                      <div className="break-all text-[11px] text-[var(--admin-text-muted)]">{row.player.email}</div>
                    </TD>
                    <TD className="font-bold text-[color:var(--ink-1)]">{row.player.realNameAlpha || "-"}</TD>
                    <TD className="whitespace-nowrap">{row.player.dateOfBirth ? formatJstDate(row.player.dateOfBirth) : "-"}</TD>
                    <TD>
                      <div className="flex flex-wrap gap-2">
                        {row.passportImageKey && <Button
                          size="sm"
                          variant="secondary"
                          disabled={loadingDocumentKey !== null}
                          onClick={() => row.passportImageKey && void previewDocument(row, "パスポート", row.passportImageKey)}
                        >
                          {loadingDocumentKey === row.passportImageKey ? "読込中..." : "パスポート"}
                        </Button>}
                        {!row.passportImageKey && !selfieImageKey && <span>書類は保存されていません</span>}
                        {selfieImageKey && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={loadingDocumentKey !== null}
                            onClick={() => void previewDocument(row, "本人写真", selfieImageKey)}
                          >
                            {loadingDocumentKey === selfieImageKey ? "読込中..." : "本人写真"}
                          </Button>
                        )}
                      </div>
                    </TD>
                    <TD>
                      {row.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                      {row.status === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                      {row.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                    </TD>
                    <TD className="whitespace-nowrap text-[12px]">{formatJst(row.createdAt)}</TD>
                    <TD className="text-right">
                      {row.status === "pending" ? (
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" disabled={reviewingId !== null} onClick={() => setRejectTarget(row)}>却下</Button>
                          <Button size="sm" disabled={reviewingId !== null} onClick={() => setApproveTarget(row)}>
                            {isReviewing ? "処理中..." : "承認"}
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-col items-end gap-2">
                          <span className="text-[12px] text-[var(--admin-text-muted)]">{row.rejectReason ?? "-"}</span>
                          {(row.passportImageKey || selfieImageKey) && (
                            <Button size="sm" variant="ghost" disabled={reviewingId !== null}
                              onClick={() => void review(row.status === "approved" ? "/api/kyc/approve" : "/api/kyc/reject", row)}>
                              {isReviewing ? "処理中..." : "画像削除を再試行"}
                            </Button>
                          )}
                        </div>
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </DataTable>
        ) : null}
      </div>

      <ConfirmModal
        open={approveTarget !== null}
        onClose={() => setApproveTarget(null)}
        onConfirm={() => approveTarget ? review("/api/kyc/approve", approveTarget) : undefined}
        title="本人確認を承認しますか？"
        description={`「${approveTarget?.player.screenName ?? ""}」の本人確認を承認します。審査後、提出画像は削除されます。`}
        confirmLabel="承認する"
        closeDisabled={reviewingId !== null}
      />

      <Modal
        open={rejectTarget !== null}
        onClose={() => {
          if (reviewingId) return;
          setRejectTarget(null);
          setRejectReason("");
        }}
        title="本人確認を却下しますか？"
        closeDisabled={reviewingId !== null}
        footer={
          <>
            <Button variant="ghost" disabled={reviewingId !== null} onClick={() => setRejectTarget(null)}>キャンセル</Button>
            <Button
              variant="danger"
              disabled={!rejectTarget || reviewingId !== null}
              onClick={() => rejectTarget && void review("/api/kyc/reject", rejectTarget, rejectReason)}
            >
              {reviewingId ? "却下処理中..." : "却下する"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>却下理由（任意）</FieldLabel>
          <Textarea value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="却下理由を入力" />
        </FormRow>
      </Modal>

      <DocumentPreviewModal document={documentPreview} onClose={() => setDocumentPreview(null)} />
    </PageContainer>
  );
}
