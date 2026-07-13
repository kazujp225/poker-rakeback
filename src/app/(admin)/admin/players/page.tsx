"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Input } from "@/components/ui/input";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StageTag } from "@/components/ui/stage-tag";
import { formatJst } from "@/lib/mock-store/selectors";
import type { RegistrationStage } from "@/lib/mock-store/types";

type PlayerRow = {
  id: string;
  screenName: string;
  realNameAlpha: string;
  email: string;
  status: string;
  registrationStage: string;
  createdAt: string;
};

export default function AdminPlayersPage() {
  const [q, setQ] = useState("");
  const [allPlayers, setAllPlayers] = useState<PlayerRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/players/list")
      .then((res) => res.json())
      .then((data) => { if (data?.players) setAllPlayers(data.players); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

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

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated stickyActions>
          <THead>
            <TR>
              <TH>スクリーンネーム</TH>
              <TH>本名（アルファベット）</TH>
              <TH>メール</TH>
              <TH>登録ステータス</TH>
              <TH>アカウント</TH>
              <TH>登録日</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {players.length === 0 && <EmptyRow colSpan={7}>該当プレイヤーがいません</EmptyRow>}
            {players.map((p) => (
              <TR key={p.id}>
                <TD className="font-bold text-[#E5E7EB]">{p.screenName}</TD>
                <TD>{p.realNameAlpha}</TD>
                <TD className="text-[12px]">{p.email}</TD>
                <TD>
                  <StageTag stage={p.registrationStage as RegistrationStage} />
                </TD>
                <TD>
                  {p.status === "active" && <StatusTag tone="success">有効</StatusTag>}
                  {p.status === "suspended" && <StatusTag tone="warning">停止中</StatusTag>}
                  {p.status === "deleted" && <StatusTag tone="danger">削除済</StatusTag>}
                </TD>
                <TD className="text-[12px]">{formatJst(p.createdAt)}</TD>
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
