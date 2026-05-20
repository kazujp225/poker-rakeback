"use client";

import Link from "next/link";
import { use } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StageTag } from "@/components/ui/stage-tag";
import {
  formatJst,
  formatJstDate,
  getCountryById,
  getPendingPointsOfPlayer,
  getPlayerBalance,
  getRoomById,
} from "@/lib/mock-store/selectors";
export default function AdminPlayerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { state } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const player = state.players.find((p) => p.id === id);
  if (!player) {
    return (
      <PageContainer>
        <Card>
          <p className="mb-2">該当するプレイヤーが見つかりません。</p>
          <Link href="/admin/players" className="text-[#2864f0] underline">
            一覧へ戻る
          </Link>
        </Card>
      </PageContainer>
    );
  }

  const promos = state.promoApplications.filter((a) => a.playerId === id);
  const cards = state.playerCards.filter((c) => c.playerId === id);
  const sessions = state.sessions.filter((s) => s.playerId === id);
  const ledger = state.ledger.filter((e) => e.playerId === id);
  const availabilities = state.availabilities
    .filter((a) => a.playerId === id)
    .sort((a, b) => (a.startDate > b.startDate ? -1 : 1));
  const balance = getPlayerBalance(state, id);
  const pendingPts = getPendingPointsOfPlayer(state, id);

  return (
    <PageContainer>
      <PageHeader
        title={player.screenName}
        description={`${player.realNameAlpha} / ${player.email}`}
        actions={
          <Link href="/admin/players" className="text-[#2864f0] text-[13px] font-bold hover:underline">
            ← 一覧へ戻る
          </Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-4 mb-6">
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">登録ステータス</p>
          <StageTag stage={player.registrationStage} />
        </Card>
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">ポイント残高</p>
          <p className="text-[24px] font-bold tabular-nums">{balance.toLocaleString()}pt</p>
          {pendingPts > 0 && (
            <p className="text-[12px] text-[#555555] mt-1">
              承認待ち +{pendingPts.toLocaleString()}pt
            </p>
          )}
        </Card>
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">セッション件数</p>
          <p className="text-[24px] font-bold tabular-nums">{sessions.length}</p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">最終稼働</p>
          <p className="text-[14px] font-bold">{formatJst(player.lastActiveAt)}</p>
        </Card>
      </div>

      <SectionHeader title="プロモ申込" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>国</TH>
              <TH>訪問予定</TH>
              <TH>管理者ステータス</TH>
              <TH>申込日</TH>
              <TH>レビュー日</TH>
            </TR>
          </THead>
          <TBody>
            {promos.length === 0 && <EmptyRow colSpan={5} />}
            {promos.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD>{country?.name ?? "-"}</TD>
                  <TD className="text-[12px]">
                    {formatJstDate(a.visitStartDate)} 〜 {formatJstDate(a.visitEndDate)}
                  </TD>
                  <TD>
                    {a.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {a.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                    {a.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                  <TD className="text-[12px]">{formatJst(a.adminReviewedAt)}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader title="プレイヤーズカード" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>店舗</TH>
              <TH>カード番号</TH>
              <TH>登録者</TH>
              <TH>登録日</TH>
            </TR>
          </THead>
          <TBody>
            {cards.length === 0 && <EmptyRow colSpan={4} />}
            {cards.map((c) => {
              const room = getRoomById(state, c.roomId);
              return (
                <TR key={c.id}>
                  <TD>{room?.name ?? "-"}</TD>
                  <TD className="font-mono tabular-nums">{c.cardNumber}</TD>
                  <TD className="text-[12px]">
                    {c.registeredByActorType} / {c.registeredByActorId}
                  </TD>
                  <TD className="text-[12px]">{formatJst(c.createdAt)}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader title="稼働予定" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>訪問国</TH>
              <TH>期間</TH>
              <TH>時間帯</TH>
              <TH>登録日</TH>
            </TR>
          </THead>
          <TBody>
            {availabilities.length === 0 && <EmptyRow colSpan={4}>稼働予定の登録がありません</EmptyRow>}
            {availabilities.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD>{country?.name ?? "-"}</TD>
                  <TD className="text-[12px]">
                    {formatJstDate(a.startDate)} 〜 {formatJstDate(a.endDate)}
                  </TD>
                  <TD>
                    <StatusTag tone="info">
                      {a.timeSlot === "morning" ? "午前" : a.timeSlot === "afternoon" ? "午後" : a.timeSlot === "evening" ? "夜間" : "深夜"}
                    </StatusTag>
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader title="稼働セッション" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR>
              <TH>店舗</TH>
              <TH>ステータス</TH>
              <TH>レート</TH>
              <TH>開始</TH>
              <TH>終了</TH>
              <TH className="text-right">稼働(分)</TH>
            </TR>
          </THead>
          <TBody>
            {sessions.length === 0 && <EmptyRow colSpan={6} />}
            {sessions.map((s) => {
              const room = getRoomById(state, s.roomId);
              return (
                <TR key={s.id}>
                  <TD>{room?.name ?? "-"}</TD>
                  <TD>
                    {s.status === "active" && <StatusTag tone="info">稼働中</StatusTag>}
                    {s.status === "on_break" && <StatusTag tone="warning">休憩中</StatusTag>}
                    {s.status === "completed" && <StatusTag tone="success">完了</StatusTag>}
                    {s.status === "force_closed" && <StatusTag tone="danger">強制終了</StatusTag>}
                  </TD>
                  <TD>{s.currentRateLabel ?? "-"}</TD>
                  <TD className="text-[12px]">{formatJst(s.startedAt)}</TD>
                  <TD className="text-[12px]">{formatJst(s.endedAt)}</TD>
                  <TD className="text-right tabular-nums">{s.totalPlayMinutes ?? "-"}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      <SectionHeader title="ポイント台帳" />
      <DataTable>
        <THead>
          <TR>
            <TH>日時</TH>
            <TH>種別</TH>
            <TH className="text-right">増減</TH>
            <TH className="text-right">残高</TH>
            <TH>ステータス</TH>
          </TR>
        </THead>
        <TBody>
          {ledger.length === 0 && <EmptyRow colSpan={5} />}
          {ledger
            .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
            .map((e) => (
              <TR key={e.id}>
                <TD className="text-[12px]">{formatJst(e.createdAt)}</TD>
                <TD>{e.entryType}</TD>
                <TD
                  className={
                    "text-right tabular-nums font-bold " +
                    (e.pointsDelta >= 0 ? "text-[#00772f]" : "text-[#a51826]")
                  }
                >
                  {e.pointsDelta >= 0 ? "+" : ""}
                  {e.pointsDelta.toLocaleString()}
                </TD>
                <TD className="text-right tabular-nums">{e.balanceAfter.toLocaleString()}</TD>
                <TD>
                  {e.status === "applied" && <StatusTag tone="success">確定</StatusTag>}
                  {e.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {e.status === "approved" && <StatusTag tone="info">承認済</StatusTag>}
                  {e.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
              </TR>
            ))}
        </TBody>
      </DataTable>
    </PageContainer>
  );
}

