"use client";

import Link from "next/link";
import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Input } from "@/components/ui/input";
import { StatusTag, type StatusTone } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/mock-store/selectors";
import type { RegistrationStage } from "@/lib/mock-store/types";

export default function AdminPlayersPage() {
  const { state } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const [q, setQ] = useState("");
  const keyword = q.trim().toLowerCase();

  const players = state.players.filter((p) => {
    if (!keyword) return true;
    return (
      p.screenName.toLowerCase().includes(keyword) ||
      p.realNameAlpha.toLowerCase().includes(keyword) ||
      p.email.toLowerCase().includes(keyword)
    );
  });

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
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

      <DataTable>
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
              <TD className="font-bold text-[#323232]">{p.screenName}</TD>
              <TD>{p.realNameAlpha}</TD>
              <TD className="text-[12px]">{p.email}</TD>
              <TD>
                <StageTag stage={p.registrationStage} />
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
    </PageContainer>
  );
}

function StageTag({ stage }: { stage: RegistrationStage }) {
  const map: Record<RegistrationStage, { label: string; tone: StatusTone }> = {
    tier1: { label: "①仮登録", tone: "neutral" },
    tier2_applied: { label: "②承認待ち", tone: "warning" },
    tier2_approved: { label: "②承認済", tone: "info" },
    tier3: { label: "③稼働可", tone: "success" },
  };
  const { label, tone } = map[stage];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}
