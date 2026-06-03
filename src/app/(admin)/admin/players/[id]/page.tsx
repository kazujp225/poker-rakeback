"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState, useTransition } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { StageTag } from "@/components/ui/stage-tag";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { formatJst, formatJstDate, getCountryById } from "@/lib/mock-store/selectors";
import type { RegistrationStage } from "@/lib/mock-store/types";
import { approveKyc, rejectKyc } from "@/lib/actions/kyc";
import { approvePromoApplication, rejectPromoApplication } from "@/lib/actions/promo-applications";

type PlayerDetail = {
  id: string;
  email: string;
  realNameAlpha: string;
  screenName: string;
  status: string;
  registrationStage: string;
  lastActiveAt: string | null;
  createdAt: string;
};

type PromoRow = {
  id: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: string;
  adminRejectReason?: string;
  createdAt: string;
  reviewedAt: string | null;
};

type KycRow = { id: string; status: string; createdAt: string; reviewedAt: string | null };
type SessionRow = { id: string; roomName: string; status: string; currentRateLabel: string | null; startedAt: string; endedAt: string | null; totalPlayMinutes: number | null };
type LedgerRow = { id: string; entryType: string; pointsDelta: number; balanceAfter: number; status: string; createdAt: string };

// ─── 却下理由入力モーダル ─────────────────────────────────────────────────────

function RejectModal({
  open,
  title,
  onClose,
  onConfirm,
  isPending,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  isPending: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>キャンセル</Button>
          <Button variant="danger" disabled={isPending} onClick={() => onConfirm(reason)}>
            {isPending ? "処理中..." : "却下する"}
          </Button>
        </>
      }
    >
      <FormRow>
        <FieldLabel>却下理由（任意）</FieldLabel>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="理由を入力してください..."
        />
      </FormRow>
    </Modal>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

export default function AdminPlayerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { state } = useMockStore();

  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [promos, setPromos] = useState<PromoRow[]>([]);
  const [kyc, setKyc] = useState<KycRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // 却下モーダル管理
  const [rejectKycTarget, setRejectKycTarget] = useState<string | null>(null);
  const [rejectPromoTarget, setRejectPromoTarget] = useState<string | null>(null);

  const [availabilities, setAvailabilities] = useState<any[]>([]);

  const fetchData = useCallback(() => {
    fetch(`/api/players/detail?id=${encodeURIComponent(id)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.player) setPlayer(data.player);
        if (data.promos) setPromos(data.promos);
        if (data.kyc) setKyc(data.kyc);
        if (data.sessions) setSessions(data.sessions);
        if (data.ledger) setLedger(data.ledger);
        if (data.availabilities) setAvailabilities(data.availabilities);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) {
    return <PageContainer><p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p></PageContainer>;
  }

  if (!player) {
    return (
      <PageContainer>
        <Card>
          <p className="mb-2">該当するプレイヤーが見つかりません。</p>
          <Link href="/admin/players" className="text-[#2864f0] underline">一覧へ戻る</Link>
        </Card>
      </PageContainer>
    );
  }

  const balance = ledger.filter((e) => e.status === "applied").length > 0
    ? ledger.filter((e) => e.status === "applied").sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1))[0].balanceAfter
    : 0;
  const pendingPts = ledger
    .filter((e) => e.status === "pending" && e.entryType === "grant")
    .reduce((sum, e) => sum + e.pointsDelta, 0);

  // ─── KYC承認 ────────────────────────────────────────────────────────────────

  function handleApproveKyc(kycId: string) {
    startTransition(async () => {
      const r = await approveKyc(kycId);
      if (r.success) fetchData();
    });
  }

  function handleRejectKyc(kycId: string, reason: string) {
    startTransition(async () => {
      const r = await rejectKyc(kycId, reason);
      if (r.success) { setRejectKycTarget(null); fetchData(); }
    });
  }

  // ─── プロモ申込承認 ──────────────────────────────────────────────────────────

  function handleApprovePromo(promoId: string) {
    startTransition(async () => {
      const r = await approvePromoApplication(promoId);
      if (r.success) fetchData();
    });
  }

  function handleRejectPromo(promoId: string, reason: string) {
    startTransition(async () => {
      const r = await rejectPromoApplication(promoId, reason);
      if (r.success) { setRejectPromoTarget(null); fetchData(); }
    });
  }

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
          <StageTag stage={player.registrationStage as RegistrationStage} />
        </Card>
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">ポイント残高</p>
          <p className="text-[24px] font-bold tabular-nums">{balance.toLocaleString()}pt</p>
          {pendingPts > 0 && (
            <p className="text-[12px] text-[#555555] mt-1">承認待ち +{pendingPts.toLocaleString()}pt</p>
          )}
        </Card>
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">セッション件数</p>
          <p className="text-[24px] font-bold tabular-nums">{sessions.length}</p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#6B7280] mb-1">最終稼働</p>
          <p className="text-[14px] font-bold">{formatJst(player.lastActiveAt ?? undefined)}</p>
        </Card>
      </div>

      {/* KYC */}
      {kyc.length > 0 && (
        <>
          <SectionHeader title="本人確認（KYC）" />
          <div className="mb-8">
            <DataTable>
              <THead>
                <TR>
                  <TH>ステータス</TH>
                  <TH>提出日</TH>
                  <TH>審査日</TH>
                  <TH className="text-right">操作</TH>
                </TR>
              </THead>
              <TBody>
                {kyc.map((k) => (
                  <TR key={k.id}>
                    <TD>
                      {k.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                      {k.status === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                      {k.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                    </TD>
                    <TD className="text-[12px]">{formatJst(k.createdAt)}</TD>
                    <TD className="text-[12px]">{k.reviewedAt ? formatJst(k.reviewedAt) : "-"}</TD>
                    <TD className="text-right">
                      {k.status === "pending" && (
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isPending}
                            onClick={() => setRejectKycTarget(k.id)}
                          >
                            却下
                          </Button>
                          <Button
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleApproveKyc(k.id)}
                          >
                            承認
                          </Button>
                        </div>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </DataTable>
          </div>
        </>
      )}

      {/* Promo applications */}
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
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {promos.length === 0 && <EmptyRow colSpan={6} />}
            {promos.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD>{country?.name ?? a.countryId}</TD>
                  <TD className="text-[12px]">{formatJstDate(a.visitStartDate)} 〜 {formatJstDate(a.visitEndDate)}</TD>
                  <TD>
                    {a.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                    {a.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                    {a.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                  <TD className="text-[12px]">{a.reviewedAt ? formatJst(a.reviewedAt) : "-"}</TD>
                  <TD className="text-right">
                    {a.adminStatus === "pending" && (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => setRejectPromoTarget(a.id)}
                        >
                          却下
                        </Button>
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleApprovePromo(a.id)}
                        >
                          承認
                        </Button>
                      </div>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      {/* Availability */}
      <SectionHeader title="稼働予定" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR><TH>訪問国</TH><TH>期間</TH><TH>時間帯</TH><TH>登録日</TH></TR>
          </THead>
          <TBody>
            {availabilities.length === 0 && <EmptyRow colSpan={4}>稼働予定の登録がありません</EmptyRow>}
            {availabilities.map((a) => {
              const country = getCountryById(state, a.countryId);
              return (
                <TR key={a.id}>
                  <TD>{country?.name ?? "-"}</TD>
                  <TD className="text-[12px]">{formatJstDate(a.startDate)} 〜 {formatJstDate(a.endDate)}</TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      {(a.timeSlots || []).map((slot: string) => {
                        const label = slot === "morning" ? "午前" : slot === "afternoon" ? "午後" : slot === "evening" ? "夜間" : "深夜";
                        return (
                          <StatusTag key={slot} tone="info">
                            {label}
                          </StatusTag>
                        );
                      })}
                    </div>
                  </TD>
                  <TD className="text-[12px]">{formatJst(a.createdAt)}</TD>
                </TR>
              );
            })}
          </TBody>
        </DataTable>
      </div>

      {/* Sessions */}
      <SectionHeader title="稼働セッション" />
      <div className="mb-8">
        <DataTable>
          <THead>
            <TR><TH>店舗</TH><TH>ステータス</TH><TH>レート</TH><TH>開始</TH><TH>終了</TH><TH className="text-right">稼働(分)</TH></TR>
          </THead>
          <TBody>
            {sessions.length === 0 && <EmptyRow colSpan={6} />}
            {sessions.map((s) => (
              <TR key={s.id}>
                <TD>{s.roomName}</TD>
                <TD>
                  {s.status === "active" && <StatusTag tone="info">稼働中</StatusTag>}
                  {s.status === "on_break" && <StatusTag tone="warning">休憩中</StatusTag>}
                  {s.status === "completed" && <StatusTag tone="success">完了</StatusTag>}
                  {s.status === "force_closed" && <StatusTag tone="danger">強制終了</StatusTag>}
                </TD>
                <TD>{s.currentRateLabel ?? "-"}</TD>
                <TD className="text-[12px]">{formatJst(s.startedAt)}</TD>
                <TD className="text-[12px]">{s.endedAt ? formatJst(s.endedAt) : "-"}</TD>
                <TD className="text-right tabular-nums">{s.totalPlayMinutes ?? "-"}</TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      </div>

      {/* Ledger */}
      <SectionHeader title="ポイント台帳" />
      <DataTable>
        <THead>
          <TR><TH>日時</TH><TH>種別</TH><TH className="text-right">増減</TH><TH className="text-right">残高</TH><TH>ステータス</TH></TR>
        </THead>
        <TBody>
          {ledger.length === 0 && <EmptyRow colSpan={5} />}
          {ledger.map((e) => (
            <TR key={e.id}>
              <TD className="text-[12px]">{formatJst(e.createdAt)}</TD>
              <TD>{e.entryType}</TD>
              <TD className={"text-right tabular-nums font-bold " + (e.pointsDelta >= 0 ? "text-[#00772f]" : "text-[#a51826]")}>
                {e.pointsDelta >= 0 ? "+" : ""}{e.pointsDelta.toLocaleString()}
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

      {/* KYC却下モーダル */}
      <RejectModal
        open={rejectKycTarget !== null}
        title="KYCを却下しますか？"
        onClose={() => setRejectKycTarget(null)}
        onConfirm={(reason) => rejectKycTarget && handleRejectKyc(rejectKycTarget, reason)}
        isPending={isPending}
      />

      {/* プロモ却下モーダル */}
      <RejectModal
        open={rejectPromoTarget !== null}
        title="プロモ申込を却下しますか？"
        onClose={() => setRejectPromoTarget(null)}
        onConfirm={(reason) => rejectPromoTarget && handleRejectPromo(rejectPromoTarget, reason)}
        isPending={isPending}
      />
    </PageContainer>
  );
}
