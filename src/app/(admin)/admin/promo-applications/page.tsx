"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst, formatJstDate } from "@/lib/time/format";
import { getCountries } from "@/lib/actions/master";
import { DateRange } from "@/components/ui/date-range";
import {
  createPromoApprovalSingleFlight,
  handleSuccessfulPromoRejection,
} from "@/lib/admin/promo-approval-single-flight";
import {
  DocumentPreviewModal,
  DocumentThumbnail,
  type PromoDocumentPreview,
} from "@/components/promo/document-preview";

type FilterKey = "pending" | "approved" | "rejected" | "all";

type PromoRow = {
  id: string;
  playerId: string;
  promotionId?: string;
  promotionTitle: string;
  promotionVenue: string;
  playerName: string;
  playerRealName: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved" | "rejected";
  adminRejectReason?: string;
  createdAt: string;
  passportImageUrl: string;
  flightTicketImageUrl: string;
};

export default function AdminPromoApplicationsPage() {
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [rejectTarget, setRejectTarget] = useState<PromoRow | null>(null);
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<PromoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [documentPreview, setDocumentPreview] = useState<PromoDocumentPreview | null>(null);
  const [countries, setCountries] = useState<Array<{ id: string; name: string }>>([]);
  const [approvingIds, setApprovingIds] = useState<Set<string>>(() => new Set());
  const [isRejectPending, setIsRejectPending] = useState(false);
  const requestVersion = useRef(0);
  const activeFilter = useRef(filter);

  const fetchData = useCallback(async (propagateError = true) => {
    // 切替前に開始した承認操作のrefreshも、古い絞り込みを再表示させない。
    if (activeFilter.current !== filter) return;
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      // 絞り込みはサーバー側で行う。全件から最新100件だけを取ってクライアントで
      // 絞ると、承認済み/却下済みが100件を超えた時点で古い「承認待ち」が
      // キューから消え、永久に承認できなくなる。
      const query = filter === "all" ? "" : `?status=${encodeURIComponent(filter)}`;
      const res = await fetch(`/api/promo/list${query}`);
      if (!res.ok) throw new Error("promo list request failed");
      const data = await res.json();
      if (!Array.isArray(data?.records)) throw new Error("invalid promo list response");
      if (version !== requestVersion.current) return;
      setRows(data.records.map((r: Record<string, unknown>) => ({
        id: r.id,
        playerId: r.playerId,
        promotionId: r.promotionId as string | undefined,
        promotionTitle: (r.promotionTitle as string) ?? "従来のプロモ申込",
        promotionVenue: (r.promotionVenue as string) ?? "会場未設定",
        playerName: (r.player as { screenName: string })?.screenName ?? "-",
        playerRealName: (r.player as { realNameAlpha: string })?.realNameAlpha ?? "-",
        countryId: r.countryId,
        visitStartDate: r.visitStartDate,
        visitEndDate: r.visitEndDate,
        adminStatus: r.adminStatus,
        adminRejectReason: r.adminRejectReason,
        createdAt: r.createdAt,
        passportImageUrl: (r.passportImageUrl as string) ?? "",
        flightTicketImageUrl: (r.flightTicketImageUrl as string) ?? "",
      } as PromoRow)));
      setTotal(typeof data?.total === "number" ? data.total : data.records.length);
      setHasMore(Boolean(data?.hasMore));
      setLoadError(null);
    } catch (error) {
      if (version !== requestVersion.current) return;
      setLoadError("プロモ申込の読み込みに失敗しました。表示内容は最後に取得できた状態です。");
      if (propagateError) throw error;
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    activeFilter.current = filter;
    void fetchData(false);
    return () => { requestVersion.current += 1; };
  }, [fetchData, filter]);

  useEffect(() => {
    getCountries()
      .then((data) => setCountries(data))
      .catch((error: unknown) => {
        console.error("[admin/promo-applications] countries", error);
      });
  }, []);

  // サーバー側で status を絞って取得しているのでここでは再フィルタしない。
  const filtered = rows;
  const initialLoading = loading && rows.length === 0 && loadError === null;

  const approvalController = useMemo(() => createPromoApprovalSingleFlight({
    request: (applicationId) => fetch("/api/promo/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationId }),
    }),
    refresh: fetchData,
    notify: toast,
    onInFlightChange: (applicationId, inFlight) => {
      setApprovingIds((current) => {
        const next = new Set(current);
        if (inFlight) next.add(applicationId);
        else next.delete(applicationId);
        return next;
      });
    },
  }), [fetchData]);

  async function submitReject() {
    if (!rejectTarget) return;
    if (isRejectPending) return;
    setIsRejectPending(true);
    try {
      const res = await fetch("/api/promo/reject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: rejectTarget.id, reason: reason || undefined }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast(data.error ?? "却下に失敗しました", "danger");
        return;
      }
      setRejectTarget(null);
      setReason("");
      void handleSuccessfulPromoRejection({ refresh: fetchData, notify: toast });
    } catch {
      toast("通信に失敗しました。もう一度お試しください。", "danger");
    } finally {
      setIsRejectPending(false);
    }
  }

  return (
    <PageContainer className="max-sm:[&_.data-table-shell+div_select]:h-11 max-sm:[&_.data-table-shell+div_button]:h-11">
      <PageHeader
        title="プロモ申込承認"
        description="提出された書類を確認し、プロモ申込を承認・却下します"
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
            onClick={() => void fetchData(false)}
          >
            {loading ? "再取得中..." : "再試行"}
          </Button>
        </div>
      )}

      <SectionHeader
        title="申込審査キュー"
        description={
          hasMore
            ? `全${total.toLocaleString()}件中 ${filtered.length.toLocaleString()}件を表示中（絞り込んでください）`
            : `${filtered.length.toLocaleString()}件を表示中`
        }
      />
      <div
        data-ui="operations-toolbar"
        className="mb-3 flex flex-wrap items-center justify-between gap-3 border-y border-[color:var(--line-strong)] bg-[color:var(--surface-1)] px-3 py-2.5"
      >
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="申請状態で絞り込み"
        >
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
        <span className="text-[12px] text-[var(--admin-text-muted)]">
          書類を確認してから承認してください
        </span>
      </div>

      <div data-ui="operations-table" className="min-w-0">
        {initialLoading ? (
          <p className="py-8 text-center text-[13px] text-[var(--admin-text-muted)]">
            読み込み中...
          </p>
        ) : (
          <DataTable paginated stickyActions className="promo-application-table">
          <THead>
            <TR>
              <TH>プレイヤー</TH>
              <TH>プロモーション</TH>
              <TH>開催会場</TH>
              <TH column="status">申請国</TH>
              <TH>訪問予定</TH>
              <TH column="default">書類</TH>
              <TH>ステータス</TH>
              <TH>申込日時</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {filtered.length === 0 && <EmptyRow colSpan={9}>該当する申込がありません</EmptyRow>}
            {filtered.map((row) => {
              const country = countries.find((c) => c.id === row.countryId);
              const isApproving = approvingIds.has(row.id) || approvalController.isInFlight(row.id);
              return (
                <TR key={row.id}>
                  <TD>
                    <div className="font-bold text-[color:var(--ink-1)]">{row.playerName}</div>
                    <div className="text-[12px] text-[var(--admin-text-muted)]">{row.playerRealName}</div>
                  </TD>
                  <TD>
                    <div className="max-w-[220px] text-[12px] font-bold text-[color:var(--ink-1)]">
                      {row.promotionTitle}
                    </div>
                  </TD>
                  <TD>
                    <div className="max-w-[260px] text-[12px] font-bold text-[color:var(--ink-1)]">
                      {row.promotionVenue}
                    </div>
                  </TD>
                  <TD>{country?.name ?? row.countryId}</TD>
                  <TD className="text-[12px]"><DateRange start={formatJstDate(row.visitStartDate)} end={formatJstDate(row.visitEndDate)} /></TD>
                  <TD>
                    <div className="flex flex-wrap gap-2">
                      <DocumentThumbnail
                        label="パスポート"
                        url={row.passportImageUrl}
                        playerName={row.playerName}
                        onPreview={setDocumentPreview}
                      />
                      <DocumentThumbnail
                        label="航空券"
                        url={row.flightTicketImageUrl}
                        playerName={row.playerName}
                        onPreview={setDocumentPreview}
                      />
                    </div>
                  </TD>
                  <TD>
                    {row.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {row.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                    {row.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  </TD>
                  <TD className="text-[12px]">{formatJst(row.createdAt)}</TD>
                  <TD className="text-right">
                    {row.adminStatus === "pending" ? (
                      <div className="flex justify-end gap-2">
                        <Button className="min-h-11" size="sm" variant="ghost" disabled={isApproving} onClick={() => setRejectTarget(row)}>却下</Button>
                        <Button className="min-h-11" size="sm" disabled={isApproving} onClick={() => { void approvalController.approve(row.id); }}>
                          {isApproving ? "承認中..." : "承認"}
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[12px] text-[var(--admin-text-muted)]">{row.adminRejectReason ?? "-"}</span>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
          </DataTable>
        )}
      </div>

      <Modal
        open={rejectTarget !== null}
        onClose={() => {
          if (isRejectPending) return;
          setRejectTarget(null);
          setReason("");
        }}
        title="申込を却下しますか？"
        closeDisabled={isRejectPending}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={isRejectPending}
              onClick={() => {
                setRejectTarget(null);
                setReason("");
              }}
            >
              キャンセル
            </Button>
            <Button variant="danger" disabled={isRejectPending} onClick={submitReject}>
              {isRejectPending ? "却下処理中..." : "却下する"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>理由（任意）</FieldLabel>
          <Textarea
            value={reason}
            disabled={isRejectPending}
            onChange={(e) => setReason(e.target.value)}
            placeholder="例: 書類の内容が読み取れないため再提出が必要"
          />
        </FormRow>
      </Modal>

      <DocumentPreviewModal
        document={documentPreview}
        onClose={() => setDocumentPreview(null)}
      />
    </PageContainer>
  );
}
