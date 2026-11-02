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
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";
import {
  approvePointRequest,
  getAdminPendingPointRequests,
  getAdminPurchaseHistory,
  voidPointPurchase,
} from "@/lib/actions/point-payments";

type Purchase = Awaited<ReturnType<typeof getAdminPurchaseHistory>>[number];
type PendingRequest = Awaited<ReturnType<typeof getAdminPendingPointRequests>>[number];
// 取消（完了済みの決済）と却下（申請中）は同じ返却処理で、文言だけ変える。
type VoidTarget = {
  id: string;
  playerName: string;
  productName: string;
  pointsUsed: number;
  mode: "void" | "reject";
};

function statusTag(purchase: Purchase) {
  if (purchase.status === "requested") return <StatusTag tone="warning">申請中</StatusTag>;
  if (purchase.status === "completed") return <StatusTag tone="success">{purchase.fromRequest ? "承認済み" : "完了"}</StatusTag>;
  return <StatusTag tone="neutral">{purchase.fromRequest ? "却下・取消" : "取消"}</StatusTag>;
}

// 決済は店舗で行うため、日時は店舗の国の現地時刻で表示する。
function formatDate(value: string | Date, timezone: string | null | undefined) {
  return formatStoreDateTimeYmd(value, timezone);
}

export default function AdminPointPurchasesPage() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [pending, setPending] = useState<PendingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<VoidTarget | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  // 公式LINEで送られてきた取引IDやプレイヤー名で絞り込む。
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [history, requests] = await Promise.all([
        getAdminPurchaseHistory(),
        getAdminPendingPointRequests(),
      ]);
      setPurchases(history);
      setPending(requests);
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

  const keyword = query.replace(/\s/g, "").toLowerCase();
  const matches = (purchase: { paymentToken: { shortCode: string }; player: { screenName: string; email?: string | null }; productName: string }) =>
    !keyword ||
    [purchase.paymentToken.shortCode, purchase.player.screenName, purchase.player.email ?? "", purchase.productName]
      .some((value) => value.replace(/\s/g, "").toLowerCase().includes(keyword));
  const visiblePurchases = purchases.filter(matches);
  const visiblePending = pending.filter(matches);

  function openVoid(
    purchase: { id: string; productName: string; pointsUsed: number; player: { screenName: string } },
    mode: VoidTarget["mode"],
  ) {
    setVoidTarget({
      id: purchase.id,
      playerName: purchase.player.screenName,
      productName: purchase.productName,
      pointsUsed: purchase.pointsUsed,
      mode,
    });
    setVoidReason("");
  }

  async function approve(request: { id: string; productName: string; player: { screenName: string } }) {
    if (approvingId) return;
    setApprovingId(request.id);
    try {
      const result = await approvePointRequest({ purchaseId: request.id });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        `${request.player.screenName}さんの「${request.productName}」を承認しました（取引ID ${result.data.useId}）`,
        "success",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "承認に失敗しました", "danger");
    } finally {
      setApprovingId(null);
    }
  }

  async function submitVoid() {
    if (!voidTarget || voiding) return;
    const rejecting = voidTarget.mode === "reject";
    if (!voidReason.trim()) {
      toast(rejecting ? "却下理由を入力してください" : "取消理由を入力してください", "warning");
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
        rejecting
          ? `${result.data.refundedPoints.toLocaleString()}ptを返却し、申請を却下しました`
          : `${result.data.refundedPoints.toLocaleString()}ptを返却し、決済を取り消しました`,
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
        description="プレイヤーからの利用申請の承認と、全店舗のQR会計の確認ができます"
        actions={
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            更新
          </Button>
        }
      />

      <div className="mb-5">
        <Input
          type="search"
          aria-label="取引IDやプレイヤー名で検索"
          placeholder="取引ID（8桁）・プレイヤー名・商品名で検索"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <section aria-labelledby="pending-requests" className="mb-6">
        <h2 id="pending-requests" className="mb-2 flex items-center gap-2 text-[15px] font-bold text-[color:var(--ink-1)]">
          承認待ちの利用申請
          <StatusTag tone={pending.length > 0 ? "warning" : "neutral"}>{`${pending.length}件`}</StatusTag>
        </h2>
        <p className="mb-3 text-[12px] text-[color:var(--ink-3)]">
          承認すると、プレイヤーの画面に取引IDが出て、公式LINEで問い合わせできるようになります。却下するとポイントはプレイヤーに返却されます。
        </p>
        {loading ? (
          <Card className="!p-4 text-[13px] text-[color:var(--ink-3)]">読み込み中...</Card>
        ) : visiblePending.length === 0 ? (
          <Card className="!p-4 text-[13px] text-[color:var(--ink-3)]">{keyword ? "該当する承認待ちの申請はありません" : "承認待ちの申請はありません"}</Card>
        ) : (
          <div className="grid gap-2 lg:grid-cols-2">
            {visiblePending.map((request) => (
              <Card key={request.id} className="!p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-[color:var(--ink-1)]">{request.productName}</p>
                    <p className="mt-0.5 text-[12px] text-[color:var(--ink-3)]">
                      {`${request.player.screenName} ・ ${request.room.name}`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[color:var(--ink-4)]">
                      {`申請 ${formatDate(request.purchasedAt, request.room.country.timezone)} ・ 取引ID ${request.paymentToken.shortCode}`}
                    </p>
                  </div>
                  <p className="shrink-0 text-[18px] font-bold tabular-nums text-[color:var(--ink-1)]">
                    {`${request.pointsUsed.toLocaleString()}pt`}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => openVoid(request, "reject")}
                    disabled={approvingId === request.id}
                  >
                    却下
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void approve(request)}
                    disabled={approvingId !== null}
                  >
                    {approvingId === request.id ? "承認中..." : "承認する"}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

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

      <DataTable paginated>
        <THead>
          <TR>
            <TH>日時（店舗の現地時刻）</TH>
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
            <EmptyRow colSpan={7}>読み込み中...</EmptyRow>
          ) : purchases.length === 0 ? (
            <EmptyRow colSpan={7}>ポイント決済はまだありません</EmptyRow>
          ) : visiblePurchases.length === 0 ? (
            <EmptyRow colSpan={7}>該当する決済はありません</EmptyRow>
          ) : (
            visiblePurchases.map((purchase) => (
              <TR key={purchase.id}>
                <TD className="whitespace-nowrap text-[12px]">
                  {formatDate(purchase.purchasedAt, purchase.room.country.timezone)}
                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[color:var(--ink-4)]">
                    {`取引ID ${purchase.paymentToken.shortCode}`}
                  </div>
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
                    {statusTag(purchase)}
                    {purchase.status === "voided" && purchase.voidReason && (
                      <p className="mt-1 max-w-[220px] text-[11px] text-[color:var(--ink-4)]">
                        {purchase.voidReason}
                      </p>
                    )}
                  </div>
                </TD>
                <TD>
                  {purchase.status === "requested" ? (
                    <span className="text-[11px] text-[color:var(--ink-4)]">
                      上の承認待ちから処理
                    </span>
                  ) : purchase.status === "completed" ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => openVoid(purchase, "void")}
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
        title={voidTarget?.mode === "reject" ? "申請を却下する" : "決済を取り消す"}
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
              {voiding
                ? "処理中..."
                : voidTarget?.mode === "reject"
                  ? "ポイントを返却して却下"
                  : "ポイントを返却して取消"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[3px] bg-[color:var(--surface-4)] p-3">
            <p className="text-[11px] text-[color:var(--ink-3)]">
              {voidTarget?.mode === "reject" ? "対象の申請" : "対象決済"}
            </p>
            <p className="mt-1 font-bold text-[color:var(--ink)]">
              {voidTarget?.playerName} / {voidTarget?.productName}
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
              {voidTarget?.mode === "reject" ? "却下理由" : "取消理由"}{" "}
              <span className="text-[color:var(--accent-ink)]">*</span>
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
