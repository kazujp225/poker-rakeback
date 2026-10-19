"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import {
  rejectPoints,
  revertPointDecision,
} from "@/lib/actions/points";
import type {
  AdminPointFilter,
  AdminPointPageSize,
} from "@/lib/points/admin-point-page";
import { getAdminPointApprovalQueue, approveAdminPointRequests } from "@/lib/actions/admin-point-approvals";
import { reviewSessionBuyin } from "@/lib/actions/sessions";
import type { AdminApprovalEntry, AdminApprovalPage } from "@/lib/points/admin-approval-queue";
import {
  createAdminPointPollingController,
  type AdminPointPollingController,
} from "@/lib/admin/point-approval-polling";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";
import { formatLedgerNoteForDisplay } from "@/lib/points/ledger-note";

type FilterKey = AdminPointFilter;

const FILTER_LABELS: Record<FilterKey, string> = {
  pending: "承認待ち",
  confirmed: "確定",
  rejected: "却下",
  all: "全件",
};

const EMPTY_PAGE: AdminApprovalPage = {
  items: [],
  page: 1,
  pageSize: 50,
  total: 0,
  totalPages: 1,
};

function formatJst(iso: string) {
  if (!iso) return "-";
  const dateObj = new Date(iso);
  if (isNaN(dateObj.getTime())) return "-";
  const jst = new Date(dateObj.getTime() + 9 * 60 * 60 * 1000);
  const yyyy = jst.getUTCFullYear();
  const mm = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(jst.getUTCDate()).padStart(2, "0");
  const hh = String(jst.getUTCHours()).padStart(2, "0");
  const min = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

function entryTypeLabel(t: string) {
  if (t === "buyin") return "バイイン申請";
  if (t === "grant") return "稼働付与";
  if (t === "grant_bonus") return "達成ボーナス";
  if (t === "point2_activate") return "P2ポイント確定";
  return t;
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours > 0 ? `${hours}時間${remainder > 0 ? `${remainder}分` : ""}` : `${remainder}分`;
}

function summarizeApprovedPlaytime(entries: AdminApprovalEntry[]) {
  const bySession = new Map<string, {
    sessionId: string;
    startedAt: string;
    playMinutes: number;
    points: number;
  }>();

  for (const entry of entries) {
    if (!entry.sessionId || !entry.sessionStartedAt || entry.status !== "applied") continue;
    const current = bySession.get(entry.sessionId) ?? {
      sessionId: entry.sessionId,
      startedAt: entry.sessionStartedAt,
      playMinutes: entry.sessionPlayMinutes ?? 0,
      points: 0,
    };
    current.points += entry.pointsDelta;
    bySession.set(entry.sessionId, current);
  }

  const monthly = new Map<string, { minutes: number; points: number; sessions: number }>();
  const daily = new Map<string, { minutes: number; points: number; sessions: number }>();
  for (const row of bySession.values()) {
    const day = row.startedAt.slice(0, 10);
    const month = day.slice(0, 7);
    for (const [key, target] of [[month, monthly], [day, daily]] as const) {
      const value = target.get(key) ?? { minutes: 0, points: 0, sessions: 0 };
      value.minutes += row.playMinutes;
      value.points += row.points;
      value.sessions += 1;
      target.set(key, value);
    }
  }

  const toRows = (source: Map<string, { minutes: number; points: number; sessions: number }>) =>
    [...source.entries()]
      .map(([period, value]) => ({ period, ...value }))
      .sort((left, right) => right.period.localeCompare(left.period));

  return { monthly: toRows(monthly), daily: toRows(daily) };
}

// ─── ページ ───────────────────────────────────────────────────────────────────

export default function AdminPointApprovalsPage() {
  const { data: sessionData, status } = useSession();
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<AdminPointPageSize>(50);
  const [pageData, setPageData] = useState<AdminApprovalPage>(EMPTY_PAGE);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejectTarget, setRejectTarget] = useState<AdminApprovalEntry | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isPending, setIsPending] = useState(false);
  const pageDataRef = useRef<AdminApprovalPage>(EMPTY_PAGE);
  const controllerRef = useRef<AdminPointPollingController<AdminApprovalPage> | null>(null);
  const isAdmin =
    status === "authenticated" && sessionData?.user?.role === "admin";

  useEffect(() => {
    if (!isAdmin) {
      setLoading(status === "loading");
      return;
    }

    setSelected(new Set());
    const controller = createAdminPointPollingController({
      initialData: pageDataRef.current,
      load: () => getAdminPointApprovalQueue({ filter, page, pageSize }),
      onState: (next) => {
        pageDataRef.current = next.data;
        setPageData(next.data);
        setLoadError(next.error);
        setLoading(next.loading);
        if (!next.loading && !next.error) {
          const selectableIds = new Set(next.data.items.filter((entry) => entry.status === "pending" && !entry.pointsUnavailable).map((entry) => entry.id));
          setSelected((previous) => new Set([...previous].filter((id) => selectableIds.has(id))));
        }
      },
    });
    controllerRef.current = controller;
    void controller.start();

    return () => {
      controller.stop();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [filter, isAdmin, page, pageSize, status]);

  const entries = pageData.items;
  const initialLoading = loading && entries.length === 0 && !loadError;

  if (!isAdmin) {
    return (
      <PageContainer>
        <p className="py-8 text-center text-[13px] text-[var(--admin-text-muted)]">管理者としてログインしてください。</p>
      </PageContainer>
    );
  }

  // ─── 一括承認 ──────────────────────────────────────────────────────────────

  async function handleBulkApprove() {
    await handleApprove(entries.filter((entry) => selected.has(entry.id)));
  }

  async function handleApprove(targets: AdminApprovalEntry[]) {
    if (targets.length === 0 || isPending || loading || loadError) return;
    setIsPending(true);
    try {
      const result = await approveAdminPointRequests(targets.map(({ kind, sourceId }) => ({ kind, sourceId })));
      setSelected((previous) => new Set([...previous].filter((id) => !result.succeeded.includes(id))));
      if (result.approvedCount > 0) {
        toast(`${result.approvedCount}件を承認しました`, "success");
      }
      if (result.failed.length > 0) {
        toast(`${result.failed.length}件を承認できませんでした：${result.failed[0].error}`, "danger");
      } else if (result.approvedCount === 0) {
        toast("すでに処理済みです", "danger");
      }
    } catch {
      toast("承認結果を確認できませんでした。一覧を再取得して確認してください", "danger");
    } finally {
      await controllerRef.current?.refreshAfterMutation();
      setIsPending(false);
    }
  }

  async function handleSingleApprove(entry: AdminApprovalEntry) {
    await handleApprove([entry]);
  }

  async function handleRevert(entry: AdminApprovalEntry) {
    if (isPending || entry.kind !== "ledger") return;
    const what = entry.status === "rejected" ? "却下" : "承認";
    if (!window.confirm(`${entry.playerName} の +${entry.pointsDelta.toLocaleString()}pt の${what}を取り消して、承認待ちに戻しますか？`)) return;
    setIsPending(true);
    try {
      const result = await revertPointDecision(entry.sourceId);
      if (result.success) {
        toast(`${what}を取り消し、承認待ちに戻しました`, "success");
        await controllerRef.current?.refreshAfterMutation();
      } else {
        toast(result.error ?? "取り消しに失敗しました", "danger");
      }
    } catch {
      toast("取り消しに失敗しました", "danger");
    } finally {
      setIsPending(false);
    }
  }

  // ─── 却下 ──────────────────────────────────────────────────────────────────

  async function handleRejectSubmit() {
    if (!rejectTarget) return;
    if (isPending) return;
    setIsPending(true);
    try {
      const result = rejectTarget.kind === "buyin"
        ? await reviewSessionBuyin({ buyinId: rejectTarget.sourceId, status: "rejected" }).then((response) =>
            response.success ? { success: true as const, data: { rejectedCount: 1 } } : response)
        : await rejectPoints([rejectTarget.sourceId], rejectReason || undefined);
      if (result.success && result.data.rejectedCount > 0) {
        toast("付与を却下しました", "info");
        setRejectTarget(null);
        setRejectReason("");
        await controllerRef.current?.refreshAfterMutation();
      } else if (result.success) {
        toast("すでに処理済みです", "danger");
      } else {
        toast(result.error ?? "却下に失敗しました", "danger");
      }
    } catch {
      toast("却下に失敗しました", "danger");
    } finally {
      setIsPending(false);
    }
  }

  // ─── チェックボックス ──────────────────────────────────────────────────────

  const pendingEntries = entries.filter((e) => e.status === "pending" && !e.pointsUnavailable);
  const playtimeTotals = summarizeApprovedPlaytime(entries);
  const allChecked = pendingEntries.length > 0 && pendingEntries.slice(0, MAX_BULK_APPROVAL).every((e) => selected.has(e.id));
  const visiblePoints = entries.reduce((sum, entry) => sum + entry.pointsDelta, 0);
  const selectedPoints = pendingEntries.reduce((sum, entry) => sum + (selected.has(entry.id) ? entry.pointsDelta : 0), 0);

  function toggleAll() {
    if (allChecked) {
      setSelected(new Set());
    } else {
      // サーバ側の一括承認上限に合わせてクリップする。
      setSelected(new Set(pendingEntries.map((e) => e.id).slice(0, MAX_BULK_APPROVAL)));
    }
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BULK_APPROVAL) next.add(id);
      return next;
    });
  }

  return (
    <PageContainer>
      <PageHeader
        title="ポイント付与承認"
        description="全店舗横断でポイント付与申請を承認します"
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
            onClick={() => void controllerRef.current?.retry()}
          >
            {loading ? "再取得中..." : "再試行"}
          </Button>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-bold text-[color:var(--ink-1)]">付与申請キュー</h2>
          <p className="mt-1 text-[13px] text-[color:var(--ink-3)]">プレイヤー・申請内容・付与ポイントを確認して承認してください。</p>
        </div>
        <div className="flex items-end gap-6 tabular-nums">
          <div>
            <p className="text-[12px] text-[color:var(--ink-3)]">{FILTER_LABELS[filter]}</p>
            <p className="mt-1 text-[26px] font-bold leading-none text-[color:var(--ink-1)]">{loading ? "—" : pageData.total.toLocaleString()}<span className="ml-1 text-[13px] font-normal">件</span></p>
          </div>
          <div className="border-l border-[color:var(--line)] pl-6">
            <p className="text-[12px] text-[color:var(--ink-3)]">表示中の付与ポイント</p>
            <p className="mt-1 text-[26px] font-bold leading-none text-[color:var(--ink-1)]">{loading ? "—" : visiblePoints.toLocaleString()}<span className="ml-1 text-[13px] font-normal">pt</span></p>
          </div>
        </div>
      </div>
      <div
        data-ui="operations-toolbar"
        className="mb-4 space-y-3"
      >
        <div
          className="flex flex-wrap gap-1 border-b border-[color:var(--line)] pb-3"
          role="group"
          aria-label="申請状態で絞り込み"
        >
          {(["pending", "confirmed", "rejected", "all"] as FilterKey[]).map((key) => (
            <Button
              key={key}
              size="sm"
              className="min-h-11 min-w-20 !shadow-none"
              aria-pressed={filter === key}
              variant={filter === key ? "primary" : "ghost"}
              disabled={isPending}
              onClick={() => {
                setSelected(new Set());
                setPage(1);
                setFilter(key);
              }}
            >
              {FILTER_LABELS[key]}
            </Button>
          ))}
        </div>
        {filter === "pending" && <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface-2)] px-4 py-2">
          {filter === "pending" && selected.size > 0 ? (
            <>
              <span className="text-[13px] font-bold text-[color:var(--ink-1)]" role="status">
                {selected.size}件を選択中 <span className="ml-3 tabular-nums">合計 {selectedPoints.toLocaleString()} pt</span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
              <Button className="min-h-11" size="sm" disabled={isPending || loading || !!loadError} onClick={handleBulkApprove}>
                {isPending ? "処理中..." : "まとめて承認"}
              </Button>
              <Button
                size="sm"
                className="min-h-11"
                variant="ghost"
                disabled={isPending}
                onClick={() => setSelected(new Set())}
              >
                選択解除
              </Button>
              </div>
            </>
          ) : (
            <span className="text-[13px] text-[var(--admin-text-muted)]">
              チェックを入れると、選択した申請をまとめて承認できます（1回{MAX_BULK_APPROVAL}件まで）。
            </span>
          )}
        </div>}
      </div>

      <div data-ui="operations-table" className="min-w-0">
        {initialLoading ? (
          <p className="py-8 text-center text-[13px] text-[var(--admin-text-muted)]">
            読み込み中...
          </p>
        ) : (
          <>
          <DataTable
            aria-label="ポイント申請一覧"
            initialPageSize={100}
            className="point-approval-table [&_tbody_td]:!py-4"
          >
            <THead>
              <TR>
                {filter === "pending" && (
                  <TH className="w-[44px] min-w-[44px]">
                    <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                      <span className="sr-only">表示中の承認待ち申請をすべて選択</span>
                      <input
                        type="checkbox"
                        aria-label="表示中の承認待ち申請をすべて選択"
                        checked={allChecked}
                        onChange={toggleAll}
                        disabled={isPending || loading || pendingEntries.length === 0}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                    </label>
                  </TH>
                )}
                <TH>プレイヤー</TH>
                <TH column="wide">店舗・申請内容</TH>
                <TH className="!w-[9.5rem] !min-w-[9.5rem] whitespace-nowrap">種別</TH>
                <TH className="min-w-[110px] whitespace-nowrap text-right">付与pt</TH>
                <TH className="min-w-[110px] whitespace-nowrap">ステータス</TH>
                <TH className="!w-[10rem] whitespace-nowrap">操作</TH>
              </TR>
            </THead>
            <TBody>
              {entries.length === 0 && (
                <EmptyRow colSpan={filter === "pending" ? 7 : 6}>
                  該当するポイント申請がありません
                </EmptyRow>
              )}
              {entries.map((e) => (
                <TR key={e.id} data-selected={selected.has(e.id) || undefined} className={selected.has(e.id) ? "bg-[color:var(--surface-4)]" : undefined}>
                  {filter === "pending" && (
                    <TD className="w-[44px] min-w-[44px]">
                      <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                        <span className="sr-only">{e.playerName}のポイント申請を選択</span>
                        <input
                          type="checkbox"
                          aria-label={`${e.playerName}のポイント申請を選択`}
                          checked={selected.has(e.id)}
                          onChange={() => toggleOne(e.id)}
                          className="h-4 w-4 accent-[var(--accent)]"
                          disabled={isPending || loading || e.status !== "pending" || e.pointsUnavailable || (selected.size >= MAX_BULK_APPROVAL && !selected.has(e.id))}
                        />
                      </label>
                    </TD>
                  )}
                  <TD>
                    <div className="text-[15px] font-bold text-[color:var(--ink-1)]">{e.playerName}</div>
                    <div className="mt-1 break-all text-[12px] text-[var(--admin-text-muted)]">{e.playerEmail}</div>
                    <div className="mt-3 text-[12px] tabular-nums text-[var(--admin-text-muted)]">受付 {formatJst(e.createdAt)}</div>
                  </TD>
                  <TD>
                    <div className="font-bold text-[color:var(--ink-1)]">{e.roomName ?? "店舗の指定なし"}</div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed">{formatLedgerNoteForDisplay(e.note)}</p>
                    {filter === "confirmed" && e.sessionPlayMinutes !== null && (
                      <p className="mt-2 text-[12px] font-bold text-[color:var(--ink-1)]">実稼働 {formatMinutes(e.sessionPlayMinutes)}</p>
                    )}
                    <details className="mt-2 text-[12px]">
                      <summary className="w-fit cursor-pointer rounded py-2 font-bold text-[color:var(--ink-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">申請の詳細</summary>
                      <dl className="mt-1 space-y-3 border-l-2 border-[color:var(--line-strong)] pl-3 text-left leading-relaxed">
                        <div><dt className="font-bold text-[color:var(--ink-1)]">備考</dt><dd className="mt-1">{formatLedgerNoteForDisplay(e.note)}</dd></div>
                        <div><dt className="font-bold text-[color:var(--ink-1)]">稼働開始</dt><dd className="tabular-nums">{e.sessionStartedAt ? formatJst(e.sessionStartedAt) : "-"}</dd></div>
                        <div><dt className="font-bold text-[color:var(--ink-1)]">稼働終了</dt><dd className="tabular-nums">{e.sessionEndedAt ? formatJst(e.sessionEndedAt) : "-"}</dd></div>
                        <div><dt className="font-bold text-[color:var(--ink-1)]">実稼働</dt><dd>{e.sessionPlayMinutes === null ? "-" : formatMinutes(e.sessionPlayMinutes)}</dd></div>
                      </dl>
                    </details>
                  </TD>
                  <TD className="min-w-[120px] whitespace-nowrap">
                    <StatusTag tone={e.entryType === "grant_bonus" ? "warning" : "info"}>
                      {entryTypeLabel(e.entryType)}
                    </StatusTag>
                  </TD>
                  <TD className="min-w-[110px] whitespace-nowrap text-right tabular-nums font-bold text-[color:var(--success-ink)]">
                    {e.pointsUnavailable ? <span className="text-[color:var(--danger-ink)]">設定を確認</span> : <><span className="text-[20px]">+{e.pointsDelta.toLocaleString()}</span><span className="ml-1 text-[12px]">pt</span></>}
                  </TD>
                  <TD className="min-w-[110px] whitespace-nowrap">
                    {e.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {e.status === "applied" && <StatusTag tone="success">確定</StatusTag>}
                    {e.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                    {e.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  </TD>
                  <TD className="whitespace-nowrap">
                    {e.status === "pending" ? (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="min-h-11 !shadow-none"
                          disabled={isPending || loading || !!loadError || e.pointsUnavailable}
                          onClick={() => handleSingleApprove(e)}
                        >
                          承認
                        </Button>
                        <Button
                          size="sm"
                          className="min-h-11"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => {
                            setRejectTarget(e);
                            setRejectReason("");
                          }}
                        >
                          却下
                        </Button>
                      </div>
                    ) : e.kind === "ledger" && (e.entryType === "grant" || e.entryType === "grant_bonus") ? (
                      <Button
                        size="sm"
                        className="min-h-11"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() => handleRevert(e)}
                      >
                        {e.status === "rejected" ? "却下を取消" : "承認を取消"}
                      </Button>
                    ) : (
                      <span className="text-[12px] text-[var(--admin-text-muted)]">-</span>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>
          {pageData.total > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[color:var(--ink-3)]">
            <span
              className="tabular-nums"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {`${(pageData.page - 1) * pageData.pageSize + 1}〜${Math.min(pageData.page * pageData.pageSize, pageData.total)} / ${pageData.total}件`}
            </span>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
              <label className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                <span>表示件数</span>
                <select
                  aria-label="表示件数"
                  value={pageSize}
                  onChange={(event) => {
                    setSelected(new Set());
                    setPage(1);
                    setPageSize(Number(event.target.value) as AdminPointPageSize);
                  }}
                  className="h-11 rounded-[2px] border border-[color:var(--surface-5)] bg-[color:var(--surface-3)] px-2 text-[12px] text-[color:var(--ink-1)]"
                >
                  {([10, 25, 50, 100] as AdminPointPageSize[]).map((size) => (
                    <option key={size} value={size}>{`${size}件`}</option>
                  ))}
                </select>
              </label>
              {/* 前へ/位置/次へ は1つの塊として折り返す（「次へ」だけ取り残されないように）。 */}
              <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                className="min-h-11"
                variant="secondary"
                disabled={loading || pageData.page === 1}
                onClick={() => {
                  setSelected(new Set());
                  setPage(Math.max(1, pageData.page - 1));
                }}
              >
                前へ
              </Button>
              <span className="min-w-14 text-center tabular-nums">
                {pageData.page} / {pageData.totalPages}
              </span>
              <Button
                size="sm"
                className="min-h-11"
                variant="secondary"
                disabled={loading || pageData.page === pageData.totalPages}
                onClick={() => {
                  setSelected(new Set());
                  setPage(Math.min(pageData.totalPages, pageData.page + 1));
                }}
              >
                次へ
              </Button>
              </div>
            </div>
          </div>
          )}
          {filter === "confirmed" && (
            <section
              data-ui="playtime-summary"
              aria-label="承認済み稼働・付与ポイント集計"
              className="mt-6 border-t border-[color:var(--line-strong)] pt-5"
            >
              <SectionHeader
                title="承認済み稼働・付与ポイント集計"
                description="表示中の確定データをセッション単位で重複除外し、月別・日別に集計します"
              />
              <div className="grid gap-4 lg:grid-cols-2">
                <DataTable aria-label="承認済み稼働の月別集計">
                  <THead>
                    <TR>
                      <TH>月</TH>
                      <TH className="whitespace-nowrap text-right">稼働時間</TH>
                      <TH className="whitespace-nowrap text-right">付与pt</TH>
                      <TH className="whitespace-nowrap text-right">セッション</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {playtimeTotals.monthly.length === 0 ? (
                      <EmptyRow colSpan={4}>承認済みの稼働実績がありません</EmptyRow>
                    ) : playtimeTotals.monthly.map((row) => (
                      <TR key={row.period}>
                        <TD>{row.period.replace("-", "/")}</TD>
                        <TD className="whitespace-nowrap text-right">{formatMinutes(row.minutes)}</TD>
                        <TD className="whitespace-nowrap text-right">+{row.points.toLocaleString()} pt</TD>
                        <TD className="whitespace-nowrap text-right">{row.sessions}件</TD>
                      </TR>
                    ))}
                  </TBody>
                </DataTable>
                <DataTable
                  aria-label="承認済み稼働の日別集計"
                  paginated
                  initialPageSize={10}
                >
                  <THead>
                    <TR>
                      <TH>日付</TH>
                      <TH className="whitespace-nowrap text-right">稼働時間</TH>
                      <TH className="whitespace-nowrap text-right">付与pt</TH>
                      <TH className="whitespace-nowrap text-right">セッション</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {playtimeTotals.daily.length === 0 ? (
                      <EmptyRow colSpan={4}>承認済みの稼働実績がありません</EmptyRow>
                    ) : playtimeTotals.daily.map((row) => (
                      <TR key={row.period}>
                        <TD>{row.period.replace(/-/g, "/")}</TD>
                        <TD className="whitespace-nowrap text-right">{formatMinutes(row.minutes)}</TD>
                        <TD className="whitespace-nowrap text-right">+{row.points.toLocaleString()} pt</TD>
                        <TD className="whitespace-nowrap text-right">{row.sessions}件</TD>
                      </TR>
                    ))}
                  </TBody>
                </DataTable>
              </div>
            </section>
          )}
          </>
        )}
      </div>

      <style jsx global>{`
        @container data-table (max-width: 1100px) {
          .point-approval-table tbody td {
            padding-top: 0.75rem !important;
            padding-bottom: 0.75rem !important;
          }
          .point-approval-table tbody td:is([data-column-kind="status"], [data-column-kind="amount"], [data-column-kind="action"]) {
            grid-template-columns: 5.5rem minmax(0, 1fr);
            align-items: center;
          }
          .point-approval-table tbody td:is([data-column-kind="status"], [data-column-kind="amount"], [data-column-kind="action"]) .data-table-cell-content {
            grid-column: 2;
          }
          .point-approval-table tbody td[data-label=""] {
            display: block;
          }
          .point-approval-table tbody td[data-label=""] label {
            justify-content: flex-start;
          }
          .point-approval-table tbody tr[data-selected="true"] {
            border-color: var(--accent);
          }
        }
      `}</style>

      {/* 却下モーダル */}
      <Modal
        open={rejectTarget !== null}
        onClose={() => {
          if (isPending) return;
          setRejectTarget(null);
          setRejectReason("");
        }}
        title="付与を却下しますか？"
        closeDisabled={isPending}
        footer={
          <>
            <Button
              variant="ghost"
              disabled={isPending}
              onClick={() => {
                setRejectTarget(null);
                setRejectReason("");
              }}
            >
              キャンセル
            </Button>
            <Button variant="danger" disabled={isPending} onClick={handleRejectSubmit}>
              {isPending ? "処理中..." : "却下する"}
            </Button>
          </>
        }
      >
        {rejectTarget && (
          <div className="mb-3 rounded-[3px] bg-[color:var(--surface-4)] p-3 text-[13px]">
            <span className="font-bold">{rejectTarget.playerName}</span>
            {" "} / {entryTypeLabel(rejectTarget.entryType)}
            {" "} / {rejectTarget.pointsUnavailable ? "設定を確認" : `+${rejectTarget.pointsDelta.toLocaleString()}pt`}
          </div>
        )}
        {rejectTarget?.kind === "ledger" && <FormRow>
          <FieldLabel>却下理由（任意）</FieldLabel>
          <Textarea
            value={rejectReason}
            disabled={isPending}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="理由を入力してください..."
          />
        </FormRow>}
      </Modal>
    </PageContainer>
  );
}
