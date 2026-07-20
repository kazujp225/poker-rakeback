"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StageTag } from "@/components/ui/stage-tag";
import { formatJst, formatJstDate } from "@/lib/mock-store/selectors";
import type { RegistrationStage } from "@/lib/mock-store/types";
import { getAdminPurchaseHistory } from "@/lib/actions/point-payments";
import { getAdminPointEntries, type AdminPointEntry } from "@/lib/actions/points";

type PlayerRow = {
  id: string;
  screenName: string;
  realNameAlpha: string;
  registrationStage: string;
  createdAt: string;
};

export default function AdminDashboardPage() {
  const { state } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const [dbPlayers, setDbPlayers] = useState<PlayerRow[]>([]);
  const [dbPendingPromos, setDbPendingPromos] = useState(0);
  const [dbPendingPoints, setDbPendingPoints] = useState<AdminPointEntry[]>([]);
  const [todayPurchasePoints, setTodayPurchasePoints] = useState(0);

  useEffect(() => {
    fetch("/api/players/list")
      .then((res) => res.json())
      .then((data) => { if (data?.players) setDbPlayers(data.players); })
      .catch(() => {});
    fetch("/api/promo/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) setDbPendingPromos(data.records.filter((r: { adminStatus: string }) => r.adminStatus === "pending").length);
      })
      .catch(() => {});
    getAdminPointEntries("pending")
      .then(setDbPendingPoints)
      .catch(() => {});
    getAdminPurchaseHistory()
      .then((purchases) => {
        const today = formatJstDate(new Date().toISOString());
        setTodayPurchasePoints(
          purchases
            .filter(
              (purchase) =>
                purchase.status === "completed" &&
                formatJstDate(new Date(purchase.purchasedAt).toISOString()) === today,
            )
            .reduce((sum, purchase) => sum + purchase.pointsUsed, 0),
        );
      })
      .catch(() => {});
  }, []);

  const activePlayers = dbPlayers.filter((p) => p.registrationStage !== "deleted");
  const recentPlayers = dbPlayers.slice(0, 5);

  const runningPlayersCount = state.sessions.filter(
    (s) => s.status === "active" || s.status === "on_break"
  ).length;

  const todayJst = formatJstDate(new Date().toISOString());
  const todayPendingPoints = dbPendingPoints
    .filter((e) => formatJstDate(e.createdAt) === todayJst)
    .reduce((sum, e) => sum + e.pointsDelta, 0);

  return (
    <PageContainer>
      <PageHeader title="ダッシュボード" description="全体サマリーと直近の動き" />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-6 mb-8">
        <StatCard label="登録プレイヤー" value={activePlayers.length} tone="info" />
        <StatCard label="稼働中プレイヤー" value={runningPlayersCount} tone="success" />
        <StatCard label="本日付与予定" value={todayPendingPoints} tone="success" />
        <StatCard label="プロモ 承認待ち" value={dbPendingPromos} tone="warning" />
        <StatCard label="ポイント承認待ち" value={dbPendingPoints.length} tone="warning" />
        <StatCard label="本日ポイント利用" value={todayPurchasePoints} tone="info" />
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
              <TD className="font-bold text-[#E5E7EB]">{p.screenName}</TD>
              <TD>{p.realNameAlpha}</TD>
              <TD>
                <StageTag stage={p.registrationStage as RegistrationStage} />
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
      ? "text-[#93B5FF]"
      : tone === "warning"
        ? "text-[#555555]"
        : tone === "danger"
          ? "text-[#a51826]"
          : tone === "success"
            ? "text-[#00772f]"
            : "text-[#9CA3AF]";
  return (
    <Card className="!p-3">
      <div className="text-[11px] text-[#6B7280]">{label}</div>
      <div className={"text-[28px] font-bold tabular-nums " + color}>{value}</div>
    </Card>
  );
}
