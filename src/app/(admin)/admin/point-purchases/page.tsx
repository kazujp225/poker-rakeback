"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import {
  DataTable,
  EmptyRow,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import {
  getAdminPurchaseHistory,
  voidPointPurchase,
} from "@/lib/actions/point-payments";

type Purchase = Awaited<ReturnType<typeof getAdminPurchaseHistory>>[number];

function formatDate(value: string | Date) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function AdminPointPurchasesPage() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [voidTarget, setVoidTarget] = useState<Purchase | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  // 公式LINEで送られてきた利用IDやプレイヤー名で絞り込む。
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPurchases(await getAdminPurchaseHistory());
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "決済履歴を読み込めませんでした",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPoints = useMemo(
    () =>
      purchases
        .filter((purchase) => purchase.status === "completed")
        .reduce((sum, purchase) => sum + purchase.pointsUsed, 0),
    [purchases],
  );

  const visiblePurchases = useMemo(() => {
    const keyword = query.replace(/\s/g, "").toLowerCase();
    if (!keyword) return purchases;
    return purchases.filter((purchase) =>
      [purchase.paymentToken.shortCode, purchase.player.screenName, purchase.player.email ?? "", purchase.productName]
        .some((value) => value.replace(/\s/g, "").toLowerCase().includes(keyword)),
    );
  }, [purchases, query]);

  async function submitVoid() {
    if (!voidTarget || voiding) return;
    if (!voidReason.trim()) {
      toast("取消理由を入力してください", "warning");
      return;
    }

    setVoiding(true);
    try {
      const result = await voidPointPurchase({
        purchaseId: voidTarget.id,
        reason: voidReason.trim(),
      });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }

      toast(
        `${result.data.refundedPoints.toLocaleString()}ptを返却し、決済を取り消しました`,
        "success",
      );
      setVoidTarget(null);
      setVoidReason("");
      await load();
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "決済取消に失敗しました",
        "danger",
      );
    } finally {
      setVoiding(false);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="ポイント決済履歴"
        description="全店舗のQR会計を横断して確認できます"
        actions={
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            更新
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3">
        <Card className="!p-4">
          <p className="text-[11px] text-[color:var(--ink-4)]">決済件数</p>
          <p className="mt-1 text-[28px] font-bold tabular-nums text-[color:var(--ink-1)]">
            {purchases.filter((purchase) => purchase.status === "completed").length}
            <span className="ml-1 text-[12px] text-[color:var(--ink-4)]">件</span>
          </p>
        </Card>
        <Card className="!p-4">
          <p className="text-[11px] text-[color:var(--ink-4)]">利用ポイント</p>
          <p className="mt-1 text-[28px] font-bold tabular-nums text-[color:var(--ink-1)]">
            {totalPoints.toLocaleString()}
            <span className="ml-1 text-[12px] text-[color:var(--ink-4)]">pt</span>
          </p>
        </Card>
      </div>

      <div className="mb-3">
        <Input
          type="search"
          aria-label="利用IDやプレイヤー名で検索"
          placeholder="利用ID（8桁）・プレイヤー名・商品名で検索"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <DataTable paginated>
        <THead>
          <TR>
            <TH>日時</TH>
            <TH>利用ID</TH>
            <TH>店舗</TH>
            <TH>プレイヤー</TH>
            <TH>商品</TH>
            <TH className="text-right">利用pt</TH>
            <TH>状態</TH>
            <TH>操作</TH>
          </TR>
        </THead>
        <TBody>
          {loading ? (
            <EmptyRow colSpan={8}>読み込み中...</EmptyRow>
          ) : purchases.length === 0 ? (
            <EmptyRow colSpan={8}>ポイント決済はまだありません</EmptyRow>
          ) : visiblePurchases.length === 0 ? (
            <EmptyRow colSpan={8}>該当する決済はありません</EmptyRow>
          ) : (
            visiblePurchases.map((purchase) => (
              <TR key={purchase.id}>
                <TD className="whitespace-nowrap text-[12px]">
                  {formatDate(purchase.purchasedAt)}
                </TD>
                <TD className="whitespace-nowrap font-mono text-[12px] tabular-nums">
                  {purchase.paymentToken.shortCode}
                </TD>
                <TD className="font-bold text-[color:var(--ink-1)]">
                  {purchase.room.name}
                </TD>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">
                    {purchase.player.screenName}
                  </div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">
                    {purchase.player.email}
                  </div>
                </TD>
                <TD>{purchase.productName}</TD>
                <TD className="text-right font-bold tabular-nums">
                  {purchase.pointsUsed.toLocaleString()}
                </TD>
                <TD>
                  <div>
                    <StatusTag
                      tone={purchase.status === "completed" ? "success" : "neutral"}
                    >
                      {purchase.status === "completed" ? "完了" : "取消"}
                    </StatusTag>
                    {purchase.status === "voided" && purchase.voidReason && (
                      <p className="mt-1 max-w-[220px] text-[11px] text-[color:var(--ink-4)]">
                        {purchase.voidReason}
                      </p>
                    )}
                  </div>
                </TD>
                <TD>
                  {purchase.status === "completed" ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setVoidTarget(purchase);
                        setVoidReason("");
                      }}
                    >
                      取消・返却
                    </Button>
                  ) : (
                    <span className="text-[11px] text-[color:var(--ink-4)]">
                      取消済み
                    </span>
                  )}
                </TD>
              </TR>
            ))
          )}
        </TBody>
      </DataTable>

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => {
          if (!voiding) {
            setVoidTarget(null);
            setVoidReason("");
          }
        }}
        title="決済を取り消す"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setVoidTarget(null)}
              disabled={voiding}
            >
              戻る
            </Button>
            <Button
              variant="danger"
              onClick={() => void submitVoid()}
              disabled={voiding || !voidReason.trim()}
            >
              {voiding ? "取消処理中..." : "ポイントを返却して取消"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[3px] bg-[color:var(--surface-4)] p-3">
            <p className="text-[11px] text-[color:var(--ink-3)]">対象決済</p>
            <p className="mt-1 font-bold text-[color:var(--ink)]">
              {voidTarget?.player.screenName} / {voidTarget?.productName}
            </p>
            <p className="mt-1 text-[13px] font-black text-[color:var(--tone-danger-ink)]">
              {voidTarget?.pointsUsed.toLocaleString()}ptを返却
            </p>
          </div>
          <div>
            <label
              htmlFor="void-reason"
              className="mb-1 block font-bold text-[color:var(--ink-1)]"
            >
              取消理由 <span className="text-[color:var(--accent-ink)]">*</span>
            </label>
            <Textarea
              id="void-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              maxLength={300}
              placeholder="例: 商品選択を誤ったため"
              disabled={voiding}
            />
          </div>
          <p className="text-[12px] leading-5 text-[color:var(--ink-3)]">
            ポイントは即時返却され、在庫管理対象の商品は在庫も1件戻ります。この操作は元に戻せません。
          </p>
        </div>
      </Modal>
    </PageContainer>
  );
}
