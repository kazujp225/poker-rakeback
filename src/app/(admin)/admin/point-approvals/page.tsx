"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import {
  getAdminPointEntries,
  approvePoints,
  rejectPoints,
} from "@/lib/actions/points";
import type {
  AdminPointEntry,
  AdminPointFilter,
  AdminPointPage,
  AdminPointPageSize,
} from "@/lib/points/admin-point-page";
import {
  createAdminPointPollingController,
  type AdminPointPollingController,
} from "@/lib/admin/point-approval-polling";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { SessionBuyinRequests } from "@/components/promo/session-buyin-requests";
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

const EMPTY_PAGE: AdminPointPage = {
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
  if (t === "grant") return "稼働付与";
  if (t === "grant_bonus") return "達成ボーナス";
  return t;
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours > 0 ? `${hours}時間${remainder > 0 ? `${remainder}分` : ""}` : `${remainder}分`;
}

function summarizeApprovedPlaytime(entries: AdminPointEntry[]) {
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
  const [pageData, setPageData] = useState<AdminPointPage>(EMPTY_PAGE);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejectTarget, setRejectTarget] = useState<AdminPointEntry | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isPending, setIsPending] = useState(false);
  const pageDataRef = useRef<AdminPointPage>(EMPTY_PAGE);
  const controllerRef = useRef<AdminPointPollingController<AdminPointPage> | null>(null);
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
      load: () => getAdminPointEntries({ filter, page, pageSize }),
      onState: (next) => {
        pageDataRef.current = next.data;
        setPageData(next.data);
        setLoadError(next.error);
        setLoading(next.loading);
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
    const ids = Array.from(selected);
    if (ids.length === 0 || isPending) return;
    setIsPending(true);
    try {
      const result = await approvePoints(ids);
      if (result.success && result.data.approvedCount > 0) {
        toast(`${result.data.approvedCount}件を承認しました`, "success");
        setSelected(new Set());
        await controllerRef.current?.refreshAfterMutation();
      } else if (result.success) {
        toast("すでに処理済みです", "danger");
      } else {
        toast(result.error ?? "承認に失敗しました", "danger");
      }
    } catch {
      toast("承認に失敗しました", "danger");
    } finally {
      setIsPending(false);
    }
  }

  async function handleSingleApprove(entry: AdminPointEntry) {
    if (isPending) return;
    setIsPending(true);
    try {
      const result = await approvePoints([entry.id]);
      if (result.success && result.data.approvedCount > 0) {
        toast(`+${entry.pointsDelta.toLocaleString()}pt を付与しました`, "success");
        await controllerRef.current?.refreshAfterMutation();
      } else if (result.success) {
        toast("すでに処理済みです", "danger");
      } else {
        toast(result.error ?? "承認に失敗しました", "danger");
      }
    } catch {
      toast("承認に失敗しました", "danger");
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
      const result = await rejectPoints([rejectTarget.id], rejectReason || undefined);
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

  const pendingEntries = entries.filter((e) => e.status === "pending");
  const playtimeTotals = summarizeApprovedPlaytime(entries);
  const allChecked = pendingEntries.length > 0 && pendingEntries.every((e) => selected.has(e.id));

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
      next.has(id) ? next.delete(id) : next.add(id);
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

      <SessionBuyinRequests pendingOnly />

      <SectionHeader
        title="付与申請キュー"
        description={`${pageData.total.toLocaleString()}件の申請を、状態と受付順で確認します`}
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
          {(["pending", "confirmed", "rejected", "all"] as FilterKey[]).map((key) => (
            <Button
              key={key}
              size="sm"
              className="min-h-11"
              aria-pressed={filter === key}
              variant={filter === key ? "primary" : "secondary"}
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
        <div className="flex min-h-11 flex-wrap items-center justify-end gap-2">
          {filter === "pending" && selected.size > 0 ? (
            <>
              <span className="text-[13px] font-bold text-[color:var(--info-ink)]">
                {selected.size}件を選択中
              </span>
              <Button className="min-h-11" size="sm" disabled={isPending} onClick={handleBulkApprove}>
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
            </>
          ) : (
            <span className="text-[12px] text-[var(--admin-text-muted)]">
              {filter === "pending" ? "行を選択すると一括承認できます" : FILTER_LABELS[filter]}
            </span>
          )}
        </div>
      </div>

      <div data-ui="operations-table" className="min-w-0">
        {initialLoading ? (
          <p className="py-8 text-center text-[13px] text-[var(--admin-text-muted)]">
            読み込み中...
          </p>
        ) : (
          <>
          <DataTable
            stickyActions
            // 承認待ちは min-width:100% でコンテナに収まるので横スクロール領域にしない。11列ある確定タブだけ付ける。
            wideScrollable={filter === "confirmed"}
            scrollLabel="ポイント申請一覧（横スクロール可能）"
            className={filter === "confirmed" ? "point-approval-table--confirmed" : "point-approval-table"}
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
                        className="h-4 w-4"
                      />
                    </label>
                  </TH>
                )}
                <TH className="min-w-[150px] whitespace-nowrap">日時</TH>
                <TH className="min-w-[220px] w-[26%]">プレイヤー</TH>
                <TH className="min-w-[160px] w-[18%]">店舗</TH>
                {filter === "confirmed" && (
                  <>
                    <TH className="min-w-[150px] whitespace-nowrap">稼働開始</TH>
                    <TH className="min-w-[150px] whitespace-nowrap">稼働終了</TH>
                    <TH column="status" className="min-w-[110px] whitespace-nowrap text-right">実稼働</TH>
                  </>
                )}
                <TH className="min-w-[120px] whitespace-nowrap">種別</TH>
                <TH className="min-w-[110px] whitespace-nowrap text-right">付与pt</TH>
                <TH className="min-w-[110px] whitespace-nowrap">ステータス</TH>
                <TH className="min-w-[180px] w-[18%]">備考</TH>
                <TH className="min-w-[150px] whitespace-nowrap text-right">操作</TH>
              </TR>
            </THead>
            <TBody>
              {entries.length === 0 && (
                <EmptyRow colSpan={filter === "pending" ? 9 : filter === "confirmed" ? 11 : 8}>
                  該当するポイント申請がありません
                </EmptyRow>
              )}
              {entries.map((e) => (
                <TR key={e.id}>
                  {filter === "pending" && (
                    <TD className="w-[44px] min-w-[44px]">
                      <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                        <span className="sr-only">{e.playerName}のポイント申請を選択</span>
                        <input
                          type="checkbox"
                          aria-label={`${e.playerName}のポイント申請を選択`}
                          checked={selected.has(e.id)}
                          onChange={() => toggleOne(e.id)}
                          className="h-4 w-4"
                          disabled={e.status !== "pending"}
                        />
                      </label>
                    </TD>
                  )}
                  <TD className="min-w-[150px] whitespace-nowrap text-[12px]">
                    {formatJst(e.createdAt)}
                  </TD>
                  <TD className="min-w-[220px] w-[26%]">
                    <div className="font-bold text-[color:var(--ink-1)]">{e.playerName}</div>
                    <div className="text-[11px] text-[var(--admin-text-muted)]">{e.playerEmail}</div>
                  </TD>
                  <TD className="min-w-[160px] w-[18%]">{e.roomName ?? "-"}</TD>
                  {filter === "confirmed" && (
                    <>
                      <TD className="min-w-[150px] whitespace-nowrap text-[12px]">
                        {e.sessionStartedAt ? formatJst(e.sessionStartedAt) : "-"}
                      </TD>
                      <TD className="min-w-[150px] whitespace-nowrap text-[12px]">
                        {e.sessionEndedAt ? formatJst(e.sessionEndedAt) : "-"}
                      </TD>
                      <TD className="min-w-[110px] whitespace-nowrap text-right tabular-nums">
                        {e.sessionPlayMinutes === null ? "-" : formatMinutes(e.sessionPlayMinutes)}
                      </TD>
                    </>
                  )}
                  <TD className="min-w-[120px] whitespace-nowrap">
                    <StatusTag tone={e.entryType === "grant_bonus" ? "warning" : "info"}>
                      {entryTypeLabel(e.entryType)}
                    </StatusTag>
                  </TD>
                  <TD className="min-w-[110px] whitespace-nowrap text-right tabular-nums font-bold text-[color:var(--success-ink)]">
                    +{e.pointsDelta.toLocaleString()} pt
                  </TD>
                  <TD className="min-w-[110px] whitespace-nowrap">
                    {e.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {e.status === "applied" && <StatusTag tone="success">確定</StatusTag>}
                    {e.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                    {e.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  </TD>
                  <TD className="min-w-[180px] w-[18%] text-[12px]">
                    {formatLedgerNoteForDisplay(e.note)}
                  </TD>
                  <TD className="min-w-[150px] whitespace-nowrap text-right">
                    {e.status === "pending" ? (
                      <div className="flex justify-end gap-2">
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
                        <Button
                          size="sm"
                          className="min-h-11"
                          disabled={isPending}
                          onClick={() => handleSingleApprove(e)}
                        >
                          承認
                        </Button>
                      </div>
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
            {" "} / +{rejectTarget.pointsDelta.toLocaleString()}pt
          </div>
        )}
        <FormRow>
          <FieldLabel>却下理由（任意）</FieldLabel>
          <Textarea
            value={rejectReason}
            disabled={isPending}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="理由を入力してください..."
          />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
