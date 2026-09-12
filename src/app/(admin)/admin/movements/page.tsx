"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { getAdminMovements } from "@/lib/actions/movements";
import {
  createMovementRequestController,
  type MovementPage,
  type MovementPageSize,
  type MovementRequestController,
} from "@/lib/admin/movements";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";

function formatJst(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  const jst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  const hour = String(jst.getUTCHours()).padStart(2, "0");
  const minute = String(jst.getUTCMinutes()).padStart(2, "0");
  return `${year}/${month}/${day} ${hour}:${minute}`;
}

function actorLabel(type: string) {
  if (type === "admin") return "管理者";
  if (type === "shop_staff") return "店舗スタッフ";
  if (type === "player") return "プレイヤー";
  return type;
}

function rateLabel(
  rate: { rateLabel: string | null; rateAmountMinor: number | null } | null,
) {
  if (!rate?.rateLabel) return "不明";
  return rate.rateAmountMinor === null
    ? rate.rateLabel
    : `${rate.rateLabel} (${rate.rateAmountMinor})`;
}

export default function AdminMovementsPage() {
  const [draftQuery, setDraftQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<MovementPageSize>(50);
  const [pageData, setPageData] = useState<MovementPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const pageDataRef = useRef<MovementPage | null>(null);
  const controllerRef = useRef<MovementRequestController<MovementPage> | null>(null);

  useEffect(() => {
    const controller = createMovementRequestController({
      initialData: pageDataRef.current,
      load: () => getAdminMovements({ query: appliedQuery, page, pageSize }),
      onState: (state) => {
        pageDataRef.current = state.data;
        setPageData(state.data);
        setLoading(state.loading);
        setLoadError(state.error);
      },
    });
    controllerRef.current = controller;
    void controller.start();

    return () => {
      controller.stop();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [appliedQuery, page, pageSize]);

  function applySearch(normalizedQuery: string) {
    if (normalizedQuery === appliedQuery && page === 1) {
      void controllerRef.current?.retry();
      return;
    }
    setPage(1);
    setAppliedQuery(normalizedQuery);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applySearch(draftQuery.trim());
  }

  const initialLoading = loading && pageData === null && loadError === null;
  const start = pageData && pageData.total > 0
    ? (pageData.page - 1) * pageData.pageSize + 1
    : 0;
  const end = pageData
    ? Math.min(pageData.page * pageData.pageSize, pageData.total)
    : 0;

  return (
    <PageContainer>
      <PageHeader
        title="テーブル移動履歴"
        description="全プレイヤーのテーブル間・レート間の移動履歴を横断的に確認できます"
        actions={
          <form onSubmit={handleSearch} className="flex w-full flex-wrap gap-2 md:w-auto">
            <Input
              aria-label="移動履歴を検索"
              className="min-w-0 flex-1 md:w-72"
              placeholder="プレイヤー名・メール・店舗名で検索"
              value={draftQuery}
              disabled={loading}
              onChange={(event) => setDraftQuery(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={loading}>検索</Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loading || (draftQuery === "" && appliedQuery === "")}
              onClick={() => {
                setDraftQuery("");
                applySearch("");
              }}
            >
              クリア
            </Button>
          </form>
        }
      />

      {loadError && (
        <div
          role="alert"
          className="mb-4 flex flex-col gap-3 rounded-[3px] border border-[color:var(--danger-ink)] bg-[color:var(--tone-danger-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">{loadError}</p>
          <Button
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={() => void controllerRef.current?.retry()}
          >
            {loading ? "再取得中..." : "再試行"}
          </Button>
        </div>
      )}

      {initialLoading ? (
        <p className="py-8 text-center text-[13px] text-[color:var(--ink-4)]">読み込み中...</p>
      ) : pageData ? (
        <>
          <DataTable>
            <THead>
              <TR>
                <TH>日時</TH>
                <TH>プレイヤー</TH>
                <TH>店舗（ルーム）</TH>
                <TH>移動元（テーブル / レート）</TH>
                <TH>移動先（テーブル / レート）</TH>
                <TH>操作者</TH>
              </TR>
            </THead>
            <TBody>
              {pageData.items.length === 0 && (
                <EmptyRow colSpan={6}>移動履歴が見つかりません</EmptyRow>
              )}
              {pageData.items.map((movement) => (
                <TR key={movement.event.id}>
                  <TD className="text-[12px]">
                    {formatJst(movement.event.occurredAt)}
                  </TD>
                  <TD className="font-bold text-[color:var(--ink-1)]">
                    {movement.player.screenName} ({movement.player.realNameAlpha})
                  </TD>
                  <TD>{movement.room.name}</TD>
                  <TD className="text-[13px] text-[color:var(--ink-3)]">
                    {movement.from?.tableName ?? "不明"} /{" "}
                    <span className="rounded bg-[color:var(--surface-4)] px-1.5 py-0.5 text-[11px] text-[color:var(--ink-1)]">
                      {rateLabel(movement.from)}
                    </span>
                  </TD>
                  <TD className="text-[13px] font-semibold text-[color:var(--info-ink)]">
                    {movement.to.tableName ?? "不明"} /{" "}
                    <span className="rounded bg-[#1e293b] px-1.5 py-0.5 text-[11px] text-[#93B5FF]">
                      {rateLabel(movement.to)}
                    </span>
                  </TD>
                  <TD className="text-[12px] text-[color:var(--ink-4)]">
                    {actorLabel(movement.actor.type)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </DataTable>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[color:var(--ink-3)]">
            <span className="tabular-nums">{`${start}〜${end} / ${pageData.total}件`}</span>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className="flex items-center gap-2 whitespace-nowrap">
                <span>表示件数</span>
                <select
                  aria-label="表示件数"
                  value={pageSize}
                  disabled={loading}
                  onChange={(event) => {
                    setPage(1);
                    setPageSize(Number(event.target.value) as MovementPageSize);
                  }}
                  className="h-8 rounded-[2px] border border-[color:var(--surface-5)] bg-[color:var(--surface-3)] px-2 text-[12px] text-[color:var(--ink-1)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {([25, 50, 100] as MovementPageSize[]).map((size) => (
                    <option key={size} value={size}>{`${size}件`}</option>
                  ))}
                </select>
              </label>
              <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={loading || pageData.page <= 1}
                onClick={() => setPage(pageData.page - 1)}
              >
                前へ
              </Button>
              <span className="whitespace-nowrap tabular-nums">
                {pageData.page} / {pageData.totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={loading || pageData.page >= pageData.totalPages}
                onClick={() => setPage(pageData.page + 1)}
              >
                次へ
              </Button>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </PageContainer>
  );
}
