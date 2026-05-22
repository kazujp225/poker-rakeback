"use client";

import { useCallback, useEffect, useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  formatJst,
  formatJstDate,
  getCountryById,
  getPlayerById,
  getShopApprovalsForApplication,
} from "@/lib/mock-store/selectors";
import type { ShopApproval } from "@/lib/mock-store/types";

type FilterKey = "pending" | "approved" | "rejected" | "all";

type PromoRow = {
  id: string;
  playerId: string;
  playerName: string;
  playerRealName: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved" | "rejected";
  adminRejectReason?: string;
  passportImageKey: string;
  flightTicketImageKey: string;
  createdAt: string;
  shopApprovals: Array<{ id: string; roomId: string; shopStatus: string; rejectReason?: string }>;
  source: "mock" | "db";
};

export default function AdminPromoApplicationsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;
  const adminId = state.auth.adminId;

  const [filter, setFilter] = useState<FilterKey>("pending");
  const [rejectTarget, setRejectTarget] = useState<PromoRow | null>(null);
  const [reason, setReason] = useState("");
  const [dbRecords, setDbRecords] = useState<PromoRow[]>([]);
  const [dbLoaded, setDbLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/promo/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setDbRecords(data.records.map((r: Record<string, unknown>) => ({
            ...r,
            playerName: (r.player as { screenName: string })?.screenName ?? "-",
            playerRealName: (r.player as { realNameAlpha: string })?.realNameAlpha ?? "-",
            shopApprovals: r.shopApprovals ?? [],
            source: "db",
          })));
        }
      })
      .catch(() => {})
      .finally(() => setDbLoaded(true));
  }, []);

  const refreshDb = useCallback(() => {
    fetch("/api/promo/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setDbRecords(data.records.map((r: Record<string, unknown>) => ({
            ...r,
            playerName: (r.player as { screenName: string })?.screenName ?? "-",
            playerRealName: (r.player as { realNameAlpha: string })?.realNameAlpha ?? "-",
            shopApprovals: r.shopApprovals ?? [],
            source: "db",
          })));
        }
      })
      .catch(() => {});
  }, []);

  // Merge DB + mock (mock only for records not in DB, only after DB loaded)
  const dbPlayerIds = new Set(dbRecords.map((r) => r.playerId));
  const mockRows: PromoRow[] = !dbLoaded ? [] : state.promoApplications
    .filter((a) => !dbPlayerIds.has(a.playerId))
    .map((a) => {
      const player = getPlayerById(state, a.playerId);
      const approvals = getShopApprovalsForApplication(state, a.id);
      return {
        id: a.id,
        playerId: a.playerId,
        playerName: player?.screenName ?? "-",
        playerRealName: player?.realNameAlpha ?? "-",
        countryId: a.countryId,
        visitStartDate: a.visitStartDate,
        visitEndDate: a.visitEndDate,
        adminStatus: a.adminStatus as PromoRow["adminStatus"],
        adminRejectReason: a.adminRejectReason,
        passportImageKey: a.passportImageKey,
        flightTicketImageKey: a.flightTicketImageKey,
        createdAt: a.createdAt,
        shopApprovals: approvals.map((sa) => ({
          id: sa.id,
          roomId: sa.roomId,
          shopStatus: sa.shopStatus,
          rejectReason: sa.rejectReason,
        })),
        source: "mock" as const,
      };
    });

  const allRows = [...dbRecords, ...mockRows].sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
  const filtered = allRows.filter((a) => filter === "all" ? true : a.adminStatus === filter);

  async function approve(row: PromoRow) {
    if (row.source === "db") {
      const res = await fetch("/api/promo/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: row.id }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast(data.error ?? "承認に失敗しました", "danger");
        return;
      }
      refreshDb();
    } else {
      const now = new Date().toISOString();
      setState((prev) => {
        const targetRooms = prev.rooms.filter(
          (r) => r.countryId === row.countryId && r.status === "active"
        );
        const newShopApprovals: ShopApproval[] = targetRooms.map((r) => ({
          id: `sa-${nanoid(8)}`,
          promoApplicationId: row.id,
          roomId: r.id,
          shopStatus: "pending",
          createdAt: now,
        }));
        return {
          ...prev,
          promoApplications: prev.promoApplications.map((a) =>
            a.id === row.id
              ? { ...a, adminStatus: "approved", adminReviewedAt: now, adminReviewedByAdminId: adminId }
              : a
          ),
          shopApprovals: [...prev.shopApprovals, ...newShopApprovals],
          players: prev.players.map((p) =>
            p.id === row.playerId && p.registrationStage === "tier2_applied"
              ? { ...p, registrationStage: "tier2_approved" }
              : p
          ),
        };
      });
    }
    toast("承認しました。対象店舗へ認証リクエストを配信しました", "success");
  }

  async function submitReject() {
    if (!rejectTarget) return;
    if (rejectTarget.source === "db") {
      const res = await fetch("/api/promo/reject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: rejectTarget.id, reason: reason || undefined }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast(data.error ?? "却下に失敗しました", "danger");
        return;
      }
      refreshDb();
    } else {
      const now = new Date().toISOString();
      const id = rejectTarget.id;
      const r = reason;
      setState((prev) => ({
        ...prev,
        promoApplications: prev.promoApplications.map((a) =>
          a.id === id
            ? { ...a, adminStatus: "rejected", adminReviewedAt: now, adminReviewedByAdminId: adminId, adminRejectReason: r }
            : a
        ),
      }));
    }
    toast("申込を却下しました", "info");
    setRejectTarget(null);
    setReason("");
  }

  return (
    <PageContainer>
      <PageHeader
        title="プロモ申込承認"
        description="提出された書類を確認し、対象地域の店舗へ認証リクエストを配信します"
        actions={
          <div className="flex gap-2">
            {(["pending", "approved", "rejected", "all"] as FilterKey[]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "primary" : "secondary"}
                onClick={() => setFilter(k)}
              >
                {k === "pending" && "承認待ち"}
                {k === "approved" && "承認済"}
                {k === "rejected" && "却下"}
                {k === "all" && "全件"}
              </Button>
            ))}
          </div>
        }
      />

      <DataTable>
        <THead>
          <TR>
            <TH>プレイヤー</TH>
            <TH>対象国</TH>
            <TH>訪問予定</TH>
            <TH>書類</TH>
            <TH>店舗認証</TH>
            <TH>ステータス</TH>
            <TH>申込日時</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {filtered.length === 0 && <EmptyRow colSpan={8}>該当する申込がありません</EmptyRow>}
          {filtered.map((row) => {
            const country = getCountryById(state, row.countryId);
            const pendingCount = row.shopApprovals.filter((a) => a.shopStatus === "pending").length;
            const approvedCount = row.shopApprovals.filter((a) => a.shopStatus === "approved").length;
            const rejectedCount = row.shopApprovals.filter((a) => a.shopStatus === "rejected").length;
            return (
              <TR key={row.id}>
                <TD>
                  <div className="font-bold text-[#E5E7EB]">{row.playerName}</div>
                  <div className="text-[12px] text-[#6B7280]">{row.playerRealName}</div>
                </TD>
                <TD>{country?.name ?? "-"}</TD>
                <TD className="text-[12px]">
                  {formatJstDate(row.visitStartDate)}
                  <br />〜 {formatJstDate(row.visitEndDate)}
                </TD>
                <TD>
                  <div className="flex flex-col gap-1">
                    <StatusTag tone="neutral">Passport</StatusTag>
                    <StatusTag tone="neutral">Flight</StatusTag>
                  </div>
                </TD>
                <TD className="text-[12px] whitespace-nowrap">
                  {row.shopApprovals.length === 0 ? (
                    <span className="text-[#6B7280]">-</span>
                  ) : (
                    <>
                      <span className="text-[#00772f] font-bold">承認 {approvedCount}</span>
                      <span className="mx-1 text-[#6B7280]">/</span>
                      <span className="text-[#555555] font-bold">待 {pendingCount}</span>
                      <span className="mx-1 text-[#6B7280]">/</span>
                      <span className="text-[#a51826] font-bold">却 {rejectedCount}</span>
                    </>
                  )}
                </TD>
                <TD>
                  {row.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {row.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                  {row.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-[12px]">{formatJst(row.createdAt)}</TD>
                <TD className="text-right">
                  {row.adminStatus === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setRejectTarget(row)}>
                        却下
                      </Button>
                      <Button size="sm" onClick={() => approve(row)}>
                        承認
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#6B7280]">
                      {row.adminRejectReason ?? "-"}
                    </span>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>

      <Modal
        open={rejectTarget !== null}
        onClose={() => { setRejectTarget(null); setReason(""); }}
        title="申込を却下しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setRejectTarget(null); setReason(""); }}>
              キャンセル
            </Button>
            <Button variant="danger" onClick={submitReject}>
              却下する
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>理由（任意）</FieldLabel>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="例: 書類の内容が読み取れないため再提出が必要"
          />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
