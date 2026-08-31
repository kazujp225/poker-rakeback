"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Input } from "@/components/ui/input";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/mock-store/selectors";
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
  const [allPlayers, setAllPlayers] = useState<PlayerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    fetchJson<{ players?: PlayerRow[] }>("/api/players/list")
      .then((data) => { if (data?.players) setAllPlayers(data.players); })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const keyword = q.trim().toLowerCase();
  const players = allPlayers.filter((p) => {
    if (!keyword) return true;
    return (
      p.screenName.toLowerCase().includes(keyword) ||
      p.realNameAlpha.toLowerCase().includes(keyword) ||
      p.email.toLowerCase().includes(keyword)
    );
  });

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

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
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
                  <div className="font-bold text-[#E5E7EB]">{p.realNameAlpha}</div>
                  <div className="text-[11px] text-[#6B7280]">{p.screenName}</div>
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
                    <span className="text-[#6B7280]">-</span>
                  )}
                </TD>
                <TD className="text-right font-bold tabular-nums text-[#E5E7EB]">
                  {p.balance.toLocaleString()}pt
                </TD>
                <TD className="tabular-nums">{p.exchangeHistoryCount}件</TD>
                <TD className="tabular-nums">{p.promoHistoryCount}件</TD>
                <TD className="text-[12px]">{formatJst(p.lastActiveAt ?? undefined)}</TD>
                <TD className="text-right">
                  <Link
                    href={`/admin/players/${p.id}`}
                    className="text-[#2864f0] text-[13px] font-bold hover:underline"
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
