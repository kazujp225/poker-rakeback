"use client";

import { useCallback, useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst } from "@/lib/mock-store/selectors";

type FilterKey = "pending" | "approved" | "rejected" | "all";

type KycRow = {
  id: string;
  playerId: string;
  playerName: string;
  playerRealName: string;
  playerDob: string;
  playerEmail: string;
  passportImageKey: string;
  selfieImageKey?: string;
  status: "pending" | "approved" | "rejected";
  reviewedAt?: string;
  rejectReason?: string;
  createdAt: string;
};

export default function AdminKycVerificationsPage() {
  const [filter, setFilter] = useState<FilterKey>("pending");
  const [detailTarget, setDetailTarget] = useState<KycRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<KycRow | null>(null);
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<KycRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(() => {
    fetch("/api/kyc/list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) {
          setRows(data.records.map((r: Record<string, unknown>) => {
            const player = r.player as { screenName: string; realNameAlpha: string; email: string; dateOfBirth: string };
            return {
              id: r.id,
              playerId: r.playerId,
              playerName: player.screenName,
              playerRealName: player.realNameAlpha,
              playerDob: player.dateOfBirth,
              playerEmail: player.email,
              passportImageKey: r.passportImageKey,
              selfieImageKey: r.selfieImageKey ?? undefined,
              status: r.status,
              reviewedAt: r.reviewedAt ?? undefined,
              rejectReason: r.rejectReason ?? undefined,
              createdAt: r.createdAt,
            } as KycRow;
          }));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = rows.filter((v) => filter === "all" ? true : v.status === filter);
  const pendingCount = rows.filter((v) => v.status === "pending").length;

  async function approve(row: KycRow) {
    const res = await fetch("/api/kyc/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kycId: row.id }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      toast(data.error ?? "承認に失敗しました", "danger");
      return;
    }
    toast("本人確認を承認しました", "success");
    setDetailTarget(null);
    fetchData();
  }

  async function submitReject() {
    if (!rejectTarget) return;
    const res = await fetch("/api/kyc/reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kycId: rejectTarget.id, reason: reason || undefined }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      toast(data.error ?? "却下に失敗しました", "danger");
      return;
    }
    toast("本人確認を却下しました", "info");
    setRejectTarget(null);
    setDetailTarget(null);
    setReason("");
    fetchData();
  }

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

      {loading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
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
            {filtered.map((row) => (
              <TR key={row.id}>
                <TD>
                  <div className="font-bold text-[#E5E7EB]">{row.playerName}</div>
                  <div className="text-[12px] text-[#6B7280]">{row.playerRealName}</div>
                  <div className="text-[11px] text-[#6B7280]">DOB: {row.playerDob}</div>
                </TD>
                <TD>
                  <div className="flex flex-col gap-1">
                    <StatusTag tone="neutral">パスポート</StatusTag>
                    {row.selfieImageKey && <StatusTag tone="neutral">本人写真</StatusTag>}
                  </div>
                </TD>
                <TD>
                  {row.status === "pending" && <StatusTag tone="warning">承認待ち</StatusTag>}
                  {row.status === "approved" && <StatusTag tone="success">承認済</StatusTag>}
                  {row.status === "rejected" && <StatusTag tone="danger">却下</StatusTag>}
                </TD>
                <TD className="text-[12px]">{formatJst(row.createdAt)}</TD>
                <TD className="text-[12px]">{row.reviewedAt ? formatJst(row.reviewedAt) : "-"}</TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setDetailTarget(row)}>
                      詳細
                    </Button>
                    {row.status === "pending" && (
                      <Button size="sm" onClick={() => approve(row)}>承認</Button>
                    )}
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        title="本人確認 詳細"
        maxWidth="max-w-lg"
        footer={
          detailTarget?.status === "pending" ? (
            <>
              <Button variant="ghost" onClick={() => setRejectTarget(detailTarget)}>却下</Button>
              <Button onClick={() => detailTarget && approve(detailTarget)}>承認</Button>
            </>
          ) : undefined
        }
      >
        {detailTarget && <KycDetailContent row={detailTarget} />}
      </Modal>

      <Modal
        open={rejectTarget !== null}
        onClose={() => { setRejectTarget(null); setReason(""); }}
        title="本人確認を却下しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setRejectTarget(null); setReason(""); }}>キャンセル</Button>
            <Button variant="danger" onClick={submitReject}>却下する</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>理由（任意）</FieldLabel>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="例: パスポートの写真が不鮮明なため再提出が必要" />
        </FormRow>
      </Modal>
    </PageContainer>
  );
}

function KycDetailContent({ row }: { row: KycRow }) {
  const [passportUrl, setPassportUrl] = useState<string | null>(null);
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(true);

  useEffect(() => {
    const fetchUrls = async () => {
      try {
        const res = await fetch(`/api/kyc/image?key=${encodeURIComponent(row.passportImageKey)}`);
        const data = await res.json();
        if (data.url) setPassportUrl(data.url);

        if (row.selfieImageKey) {
          const res2 = await fetch(`/api/kyc/image?key=${encodeURIComponent(row.selfieImageKey)}`);
          const data2 = await res2.json();
          if (data2.url) setSelfieUrl(data2.url);
        }
      } catch {
        // ignore
      } finally {
        setImgLoading(false);
      }
    };
    fetchUrls();
  }, [row.passportImageKey, row.selfieImageKey]);

  return (
    <div className="space-y-4">
      <div className="rounded-[3px] border border-[#2a2d35] p-4">
        <div className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] mb-2">PLAYER INFO</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] break-all">
          <div><span className="text-[#6B7280]">スクリーンネーム:</span> <span className="text-[#E5E7EB] font-bold">{row.playerName}</span></div>
          <div><span className="text-[#6B7280]">メール:</span> <span className="text-[#E5E7EB]">{row.playerEmail}</span></div>
          <div><span className="text-[#6B7280]">本名:</span> <span className="text-[#E5E7EB] font-bold">{row.playerRealName}</span></div>
          <div><span className="text-[#6B7280]">生年月日:</span> <span className="text-[#E5E7EB]">{row.playerDob}</span></div>
        </div>
      </div>

      <div className="rounded-[3px] border border-[#2a2d35] p-4">
        <div className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] mb-2">SUBMITTED DOCUMENTS</div>
        {imgLoading && <p className="text-[13px] text-[#6B7280]">画像を読み込み中...</p>}
        <div className="space-y-3">
          <div>
            <div className="text-[12px] font-bold text-[#E5E7EB] mb-1">パスポート顔写真ページ</div>
            {passportUrl ? (
              <img src={passportUrl} alt="パスポート" className="max-w-full max-h-60 rounded-[3px] border border-[#2a2d35] object-contain bg-[#22262E]" />
            ) : !imgLoading ? (
              <div className="h-20 w-full rounded-[3px] bg-[#22262E] flex items-center justify-center border border-[#2a2d35]">
                <span className="text-[11px] text-[#6B7280]">取得に失敗しました</span>
              </div>
            ) : null}
          </div>
          {row.selfieImageKey && (
            <div>
              <div className="text-[12px] font-bold text-[#E5E7EB] mb-1">本人確認用セルフィー</div>
              {selfieUrl ? (
                <img src={selfieUrl} alt="セルフィー" className="max-w-full max-h-60 rounded-[3px] border border-[#2a2d35] object-contain bg-[#22262E]" />
              ) : !imgLoading ? (
                <div className="h-20 w-full rounded-[3px] bg-[#22262E] flex items-center justify-center border border-[#2a2d35]">
                  <span className="text-[11px] text-[#6B7280]">取得に失敗しました</span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {row.status !== "pending" && (
        <div className="rounded-[3px] border border-[#2a2d35] p-4">
          <div className="text-[10px] font-black tracking-[0.12em] text-[#6B7280] mb-2">REVIEW RESULT</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] break-all">
            <div>
              <span className="text-[#6B7280]">結果:</span>{" "}
              {row.status === "approved" ? <span className="text-[#00772f] font-bold">承認</span> : <span className="text-[#c62828] font-bold">却下</span>}
            </div>
            <div><span className="text-[#6B7280]">審査日時:</span> <span className="text-[#E5E7EB]">{row.reviewedAt ? formatJst(row.reviewedAt) : "-"}</span></div>
            {row.rejectReason && <div className="col-span-2"><span className="text-[#6B7280]">却下理由:</span> <span className="text-[#E5E7EB]">{row.rejectReason}</span></div>}
          </div>
        </div>
      )}

      <div className="text-[12px] text-[#6B7280]">提出日時: {formatJst(row.createdAt)}</div>
    </div>
  );
}
