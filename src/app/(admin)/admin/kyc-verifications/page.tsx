"use client";

import { useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst, getPlayerById } from "@/lib/mock-store/selectors";
import type { KycVerification } from "@/lib/mock-store/types";

type FilterKey = "pending" | "approved" | "rejected" | "all";

export default function AdminKycVerificationsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;
  const adminId = state.auth.adminId;

  const [filter, setFilter] = useState<FilterKey>("pending");
  const [detailTarget, setDetailTarget] = useState<KycVerification | null>(null);
  const [rejectTarget, setRejectTarget] = useState<KycVerification | null>(null);
  const [reason, setReason] = useState("");

  const filtered = state.kycVerifications.filter((v) =>
    filter === "all" ? true : v.status === filter
  );

  function approve(kyc: KycVerification) {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      kycVerifications: prev.kycVerifications.map((v) =>
        v.id === kyc.id
          ? {
              ...v,
              status: "approved" as const,
              reviewedAt: now,
              reviewedByAdminId: adminId,
            }
          : v
      ),
    }));
    toast("本人確認を承認しました", "success");
    setDetailTarget(null);
  }

  function submitReject() {
    if (!rejectTarget) return;
    const now = new Date().toISOString();
    const id = rejectTarget.id;
    const r = reason;
    setState((prev) => ({
      ...prev,
      kycVerifications: prev.kycVerifications.map((v) =>
        v.id === id
          ? {
              ...v,
              status: "rejected" as const,
              reviewedAt: now,
              reviewedByAdminId: adminId,
              rejectReason: r || undefined,
            }
          : v
      ),
    }));
    toast("本人確認を却下しました", "info");
    setRejectTarget(null);
    setDetailTarget(null);
    setReason("");
  }

  const pendingCount = state.kycVerifications.filter((v) => v.status === "pending").length;

  return (
    <PageContainer>
      <PageHeader
        title="本人確認（KYC）"
        description="新規プレイヤーから提出されたパスポート写真・本人写真を確認し、承認または却下します"
        actions={
          <div className="flex gap-2">
            {(["pending", "approved", "rejected", "all"] as FilterKey[]).map((k) => (
              <Button
                key={k}
                size="sm"
                variant={filter === k ? "primary" : "secondary"}
                onClick={() => setFilter(k)}
              >
                {k === "pending" && `承認待ち${pendingCount > 0 ? ` (${pendingCount})` : ""}`}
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
            <TH>書類</TH>
            <TH>ステータス</TH>
            <TH>提出日時</TH>
            <TH>審査日時</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {filtered.length === 0 && <EmptyRow colSpan={6}>該当する申請がありません</EmptyRow>}
          {filtered.map((kyc) => {
            const player = getPlayerById(state, kyc.playerId);
            return (
              <TR key={kyc.id}>
                <TD>
                  <div className="font-bold text-[#E5E7EB]">{player?.screenName ?? "-"}</div>
                  <div className="text-[12px] text-[#6B7280]">{player?.realNameAlpha}</div>
                  <div className="text-[11px] text-[#6B7280]">
                    DOB: {player?.dateOfBirth ?? "-"}
                  </div>
                </TD>
                <TD>
                  <div className="flex flex-col gap-1">
                    <StatusTag tone="neutral">パスポート</StatusTag>
                    {kyc.selfieImageKey && <StatusTag tone="neutral">本人写真</StatusTag>}
                  </div>
                </TD>
                <TD>
                  {kyc.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {kyc.status === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                  {kyc.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-[12px]">{formatJst(kyc.createdAt)}</TD>
                <TD className="text-[12px]">{kyc.reviewedAt ? formatJst(kyc.reviewedAt) : "-"}</TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setDetailTarget(kyc)}>
                      詳細
                    </Button>
                    {kyc.status === "pending" && (
                      <Button size="sm" onClick={() => approve(kyc)}>
                        承認
                      </Button>
                    )}
                  </div>
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>

      {/* Detail modal */}
      <Modal
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        title="本人確認 詳細"
        maxWidth="max-w-lg"
        footer={
          detailTarget?.status === "pending" ? (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setRejectTarget(detailTarget);
                }}
              >
                却下
              </Button>
              <Button onClick={() => detailTarget && approve(detailTarget)}>
                承認
              </Button>
            </>
          ) : undefined
        }
      >
        {detailTarget && (
          <KycDetailContent kyc={detailTarget} />
        )}
      </Modal>

      {/* Reject modal */}
      <Modal
        open={rejectTarget !== null}
        onClose={() => {
          setRejectTarget(null);
          setReason("");
        }}
        title="本人確認を却下しますか？"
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
            placeholder="例: パスポートの写真が不鮮明なため再提出が必要"
          />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}

function KycDetailContent({ kyc }: { kyc: KycVerification }) {
  const { state } = useMockStore();
  const player = getPlayerById(state, kyc.playerId);
  const reviewer = kyc.reviewedByAdminId
    ? state.admins.find((a) => a.id === kyc.reviewedByAdminId)
    : undefined;

  return (
    <div className="space-y-4">
      {/* Player info */}
      <div className="rounded-[3px] border border-[#2a2d35] p-4">
        <div className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] mb-2">
          PLAYER INFO
        </div>
        <div className="grid grid-cols-2 gap-3 text-[13px]">
          <div>
            <span className="text-[#6B7280]">スクリーンネーム:</span>{" "}
            <span className="text-[#E5E7EB] font-bold">{player?.screenName ?? "-"}</span>
          </div>
          <div>
            <span className="text-[#6B7280]">メール:</span>{" "}
            <span className="text-[#E5E7EB]">{player?.email ?? "-"}</span>
          </div>
          <div>
            <span className="text-[#6B7280]">本名:</span>{" "}
            <span className="text-[#E5E7EB] font-bold">{player?.realNameAlpha ?? "-"}</span>
          </div>
          <div>
            <span className="text-[#6B7280]">生年月日:</span>{" "}
            <span className="text-[#E5E7EB]">{player?.dateOfBirth ?? "-"}</span>
          </div>
        </div>
      </div>

      {/* Documents */}
      <div className="rounded-[3px] border border-[#2a2d35] p-4">
        <div className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] mb-2">
          SUBMITTED DOCUMENTS
        </div>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-20 w-28 rounded-[3px] bg-[#22262E] flex items-center justify-center border border-[#2a2d35]">
              <span className="text-[11px] text-[#6B7280]">パスポート画像</span>
            </div>
            <div className="text-[12px] text-[#9CA3AF]">
              <div className="font-bold text-[#E5E7EB]">パスポート顔写真ページ</div>
              <div className="mt-0.5">{kyc.passportImageKey}</div>
            </div>
          </div>
          {kyc.selfieImageKey && (
            <div className="flex items-center gap-3">
              <div className="h-20 w-28 rounded-[3px] bg-[#22262E] flex items-center justify-center border border-[#2a2d35]">
                <span className="text-[11px] text-[#6B7280]">本人写真</span>
              </div>
              <div className="text-[12px] text-[#9CA3AF]">
                <div className="font-bold text-[#E5E7EB]">本人確認用セルフィー</div>
                <div className="mt-0.5">{kyc.selfieImageKey}</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Review info */}
      {kyc.status !== "pending" && (
        <div className="rounded-[3px] border border-[#2a2d35] p-4">
          <div className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] mb-2">
            REVIEW RESULT
          </div>
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div>
              <span className="text-[#6B7280]">結果:</span>{" "}
              {kyc.status === "approved" ? (
                <span className="text-[#00772f] font-bold">承認</span>
              ) : (
                <span className="text-[#c62828] font-bold">却下</span>
              )}
            </div>
            <div>
              <span className="text-[#6B7280]">審査者:</span>{" "}
              <span className="text-[#E5E7EB]">{reviewer?.name ?? "-"}</span>
            </div>
            <div>
              <span className="text-[#6B7280]">審査日時:</span>{" "}
              <span className="text-[#E5E7EB]">{formatJst(kyc.reviewedAt)}</span>
            </div>
            {kyc.rejectReason && (
              <div className="col-span-2">
                <span className="text-[#6B7280]">却下理由:</span>{" "}
                <span className="text-[#E5E7EB]">{kyc.rejectReason}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Submission date */}
      <div className="text-[12px] text-[#6B7280]">
        提出日時: {formatJst(kyc.createdAt)}
      </div>
    </div>
  );
}
