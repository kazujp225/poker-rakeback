"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag, type StatusTone } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/mock-store/selectors";
import type { RegistrationStage } from "@/lib/mock-store/types";

export default function AdminDashboardPage() {
  const { state } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const activePlayers = state.players.filter((p) => p.status === "active");
  const pendingPromos = state.promoApplications.filter((a) => a.adminStatus === "pending");
  const pendingPoints = state.ledger.filter(
    (e) => e.status === "pending" && e.entryType === "grant"
  );
  const pendingExchanges = state.exchangeRequests.filter((r) => r.status === "requested");

  const recentPlayers = [...state.players]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 5);

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader title="ダッシュボード" description="全体サマリーと直近の動き" />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mb-8">
        <StatCard label="稼働中プレイヤー" value={activePlayers.length} tone="info" />
        <StatCard label="プロモ申込 承認待ち" value={pendingPromos.length} tone="warning" />
        <StatCard label="ポイント承認待ち" value={pendingPoints.length} tone="warning" />
        <StatCard label="交換申請" value={pendingExchanges.length} tone="danger" />
      </div>

      <SectionHeader title="最近の登録プレイヤー" description="直近5件" />
      <DataTable>
        <THead>
          <TR>
            <TH>スクリーンネーム</TH>
            <TH>本名</TH>
            <TH>登録ステータス</TH>
            <TH>登録日</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {recentPlayers.length === 0 && <EmptyRow colSpan={5} />}
          {recentPlayers.map((p) => (
            <TR key={p.id}>
              <TD className="font-bold text-[#323232]">{p.screenName}</TD>
              <TD>{p.realNameAlpha}</TD>
              <TD>
                <StageTag stage={p.registrationStage} />
              </TD>
              <TD>{formatJst(p.createdAt)}</TD>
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

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "info" | "warning" | "danger" | "success" | "neutral";
}) {
  const color =
    tone === "info"
      ? "text-[#1e46aa]"
      : tone === "warning"
        ? "text-[#a86600]"
        : tone === "danger"
          ? "text-[#a51826]"
          : tone === "success"
            ? "text-[#00772f]"
            : "text-[#595959]";
  return (
    <Card className="!p-3">
      <div className="text-[11px] text-[#8c8989]">{label}</div>
      <div className={"text-[28px] font-bold tabular-nums " + color}>{value}</div>
    </Card>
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
