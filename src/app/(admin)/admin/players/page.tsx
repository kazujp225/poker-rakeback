"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Input } from "@/components/ui/input";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/time/format";
import { fetchJson } from "@/lib/api/fetch-json";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";

type PlayerRow = {
  id: string;
  screenName: string;
  realNameAlpha: string;
  email: string;
  status: string;
  registrationStage: string;
  usedStores: string[];
  balance: number;
  exchangeHistoryCount: number;
  promoHistoryCount: number;
  lastActiveAt: string | null;
  createdAt: string;
};

export default function AdminPlayersPage() {
  const [q, setQ] = useState("");
  // 入力そのままで叩くと1文字ごとにリクエストが飛ぶため、確定値を別に持つ。
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 検索はサーバー側で行う。APIは既定50件しか返さないため、
  // 受け取った1ページ目だけをクライアントで絞り込むと
  // 51人目以降が検索しても永久にヒットしない（静かな欠落）。
  const fetchData = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    const query = appliedKeyword ? `?q=${encodeURIComponent(appliedKeyword)}` : "";
    fetchJson<{ players?: PlayerRow[]; total?: number; nextCursor?: string | null }>(
      `/api/players/list${query}`,
    )
      .then((data) => {
        setPlayers(data?.players ?? []);
        setTotal(data?.total ?? 0);
        setHasMore(Boolean(data?.nextCursor));
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, [appliedKeyword]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const timer = window.setTimeout(() => setAppliedKeyword(q.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [q]);

  return (
    <PageContainer>
      <PageHeader
        title="プレイヤー管理"
        description="全プレイヤー横断で検索・詳細を閲覧します"
        actions={
          <div className="w-full md:w-80">
            <Input
              placeholder="スクリーンネーム・本名・メールで検索"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        }
      />

      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={fetchData} disabled={loading} />
      )}

      {!loading && !loadError && (
        <p className="mb-3 text-[12px] text-[color:var(--ink-4)]">
          {appliedKeyword
            ? `「${appliedKeyword}」に一致: ${total}件`
            : `全${total}件`}
          {hasMore && (
            <span className="ml-2 text-[color:var(--tone-warning-ink)]">
              {`（表示は先頭${players.length}件。絞り込んで検索してください）`}
            </span>
          )}
        </p>
      )}

      {loading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>名前</TH>
              <TH>メールアドレス</TH>
              <TH>利用店舗</TH>
              <TH className="text-right">保有ポイント</TH>
              <TH>交換履歴</TH>
              <TH>プロモ参加履歴</TH>
              <TH>最終利用日</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {players.length === 0 && <EmptyRow colSpan={8}>該当プレイヤーがいません</EmptyRow>}
            {players.map((p) => (
              <TR key={p.id}>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">{p.realNameAlpha}</div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">{p.screenName}</div>
                </TD>
                <TD className="text-[12px]">{p.email}</TD>
                <TD>
                  {p.usedStores.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {p.usedStores.map((store) => (
                        <StatusTag key={store} tone="neutral">{store}</StatusTag>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[color:var(--ink-4)]">-</span>
                  )}
                </TD>
                <TD className="text-right font-bold tabular-nums text-[color:var(--ink-1)]">
                  {p.balance.toLocaleString()}pt
                </TD>
                <TD className="tabular-nums">{`${p.exchangeHistoryCount}件`}</TD>
                <TD className="tabular-nums">{`${p.promoHistoryCount}件`}</TD>
                <TD className="text-[12px]">{formatJst(p.lastActiveAt ?? undefined)}</TD>
                <TD className="text-right">
                  <Link
                    href={`/admin/players/${p.id}`}
                    className="text-[color:var(--info-ink)] text-[13px] font-bold hover:underline"
                  >
                    詳細 →
                  </Link>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}
    </PageContainer>
  );
}
