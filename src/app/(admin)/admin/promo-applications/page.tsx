"use client";

import { useState } from "react";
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
import type { PromoApplication, ShopApproval } from "@/lib/mock-store/types";

type FilterKey = "pending" | "approved" | "rejected" | "all";

export default function AdminPromoApplicationsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;
  const adminId = state.auth.adminId;

  const [filter, setFilter] = useState<FilterKey>("pending");
  const [rejectTarget, setRejectTarget] = useState<PromoApplication | null>(null);
  const [reason, setReason] = useState("");

  const filtered = state.promoApplications.filter((a) =>
    filter === "all" ? true : a.adminStatus === filter
  );

  function approve(app: PromoApplication) {
    const now = new Date().toISOString();
    setState((prev) => {
      const targetRooms = prev.rooms.filter(
        (r) => r.countryId === app.countryId && r.status === "active"
      );
      const newShopApprovals: ShopApproval[] = targetRooms.map((r) => ({
        id: `sa-${nanoid(8)}`,
        promoApplicationId: app.id,
        roomId: r.id,
        shopStatus: "pending",
        createdAt: now,
      }));
      return {
        ...prev,
        promoApplications: prev.promoApplications.map((a) =>
          a.id === app.id
            ? {
                ...a,
                adminStatus: "approved",
                adminReviewedAt: now,
                adminReviewedByAdminId: adminId,
              }
            : a
        ),
        shopApprovals: [...prev.shopApprovals, ...newShopApprovals],
        players: prev.players.map((p) =>
          p.id === app.playerId && p.registrationStage === "tier2_applied"
            ? { ...p, registrationStage: "tier2_approved" }
            : p
        ),
      };
    });
    toast("承認しました。対象店舗へ認証リクエストを配信しました", "success");
  }

  function submitReject() {
    if (!rejectTarget) return;
    const now = new Date().toISOString();
    const id = rejectTarget.id;
    const r = reason;
    setState((prev) => ({
      ...prev,
      promoApplications: prev.promoApplications.map((a) =>
        a.id === id
          ? {
              ...a,
              adminStatus: "rejected",
              adminReviewedAt: now,
              adminReviewedByAdminId: adminId,
              adminRejectReason: r,
            }
          : a
      ),
    }));
    toast("申込を却下しました", "info");
    setRejectTarget(null);
    setReason("");
  }

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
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
          {filtered.map((app) => {
            const player = getPlayerById(state, app.playerId);
            const country = getCountryById(state, app.countryId);
            const approvals = getShopApprovalsForApplication(state, app.id);
            const pendingCount = approvals.filter((a) => a.shopStatus === "pending").length;
            const approvedCount = approvals.filter((a) => a.shopStatus === "approved").length;
            const rejectedCount = approvals.filter((a) => a.shopStatus === "rejected").length;
            return (
              <TR key={app.id}>
                <TD>
                  <div className="font-bold text-[#323232]">{player?.screenName ?? "-"}</div>
                  <div className="text-[12px] text-[#8c8989]">{player?.realNameAlpha}</div>
                </TD>
                <TD>{country?.name ?? "-"}</TD>
                <TD className="text-[12px]">
                  {formatJstDate(app.visitStartDate)}
                  <br />〜 {formatJstDate(app.visitEndDate)}
                </TD>
                <TD>
                  <div className="flex flex-col gap-1">
                    <StatusTag tone="neutral">📷 Passport</StatusTag>
                    <StatusTag tone="neutral">✈️ Flight</StatusTag>
                  </div>
                </TD>
                <TD className="text-[12px] whitespace-nowrap">
                  {approvals.length === 0 ? (
                    <span className="text-[#8c8989]">-</span>
                  ) : (
                    <>
                      <span className="text-[#00772f] font-bold">承認 {approvedCount}</span>
                      <span className="mx-1 text-[#8c8989]">/</span>
                      <span className="text-[#a86600] font-bold">待 {pendingCount}</span>
                      <span className="mx-1 text-[#8c8989]">/</span>
                      <span className="text-[#a51826] font-bold">却 {rejectedCount}</span>
                    </>
                  )}
                </TD>
                <TD>
                  {app.adminStatus === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {app.adminStatus === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                  {app.adminStatus === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-[12px]">{formatJst(app.createdAt)}</TD>
                <TD className="text-right">
                  {app.adminStatus === "pending" ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setRejectTarget(app)}>
                        却下
                      </Button>
                      <Button size="sm" onClick={() => approve(app)}>
                        承認
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[12px] text-[#8c8989]">
                      {app.adminRejectReason ?? "-"}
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
        onClose={() => {
          setRejectTarget(null);
          setReason("");
        }}
        title="申込を却下しますか？"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setRejectTarget(null);
                setReason("");
              }}
            >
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
