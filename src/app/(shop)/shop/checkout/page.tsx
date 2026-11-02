"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { QrCodeScanner } from "@/components/shop/qr-code-scanner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { Input, Textarea } from "@/components/ui/input";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import {
  completePointPurchase,
  grantPointsFromPaymentCode,
  getShopRecentPurchases,
  lookupPlayerPaymentCode,
  voidPointPurchase,
} from "@/lib/actions/point-payments";
import { getStoreProducts } from "@/lib/actions/store-products";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";

type CheckoutStage = "scan" | "player" | "product" | "confirm" | "success";
type PlayerPayment = Extract<
  Awaited<ReturnType<typeof lookupPlayerPaymentCode>>,
  { success: true }
>["data"];
type PurchaseReceipt = Extract<
  Awaited<ReturnType<typeof completePointPurchase>>,
  { success: true }
>["data"];
type StoreProduct = Awaited<ReturnType<typeof getStoreProducts>>[number];

function isQuoteProduct(product: StoreProduct) {
  return product.priceType === "quote";
}

function parseQuotePoints(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const points = Number(trimmed);
  return points >= 1 && points <= 100_000_000 ? points : null;
}
type RecentPurchase = Extract<
  Awaited<ReturnType<typeof getShopRecentPurchases>>,
  { success: true }
>["data"][number];

const STEPS: { key: CheckoutStage; number: number; label: string }[] = [
  { key: "scan", number: 1, label: "読取" },
  { key: "player", number: 2, label: "確認" },
  { key: "product", number: 3, label: "商品" },
  { key: "confirm", number: 4, label: "決済" },
  { key: "success", number: 5, label: "完了" },
];

const CATEGORY_LABEL: Record<string, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

function categoryTone(category: string): "info" | "success" | "neutral" {
  if (category === "lodging") return "info";
  if (category === "meal") return "success";
  return "neutral";
}

// 端末の時刻設定に左右されないよう、店舗の国の時刻で表示する。
function formatDateTime(value: string | Date, timezone: string | null): string {
  return formatStoreDateTimeYmd(value, timezone);
}

function normalizePaymentCodeInput(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[^0-9]/g, "")
    .slice(0, 8);
}

export default function ShopCheckoutPage() {
  const [stage, setStage] = useState<CheckoutStage>("scan");
  const [manualCode, setManualCode] = useState("");
  const [paymentCode, setPaymentCode] = useState("");
  const [player, setPlayer] = useState<PlayerPayment | null>(null);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [recentPurchases, setRecentPurchases] = useState<RecentPurchase[]>([]);
  const [roomTimezone, setRoomTimezone] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  // 要見積りの商品で、プレイヤーと決めた見積り額（pt）。
  const [quotePointsInput, setQuotePointsInput] = useState("");
  const [receipt, setReceipt] = useState<PurchaseReceipt | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isLoadingShopData, setIsLoadingShopData] = useState(true);
  const [isCompleting, setIsCompleting] = useState(false);
  const [voidTarget, setVoidTarget] = useState<RecentPurchase | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [isVoiding, setIsVoiding] = useState(false);

  const [grantOpen, setGrantOpen] = useState(false);
  const [grantPoints, setGrantPoints] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [grantIdempotencyKey, setGrantIdempotencyKey] = useState("");
  const [isGranting, setIsGranting] = useState(false);

  const loadShopData = useCallback(async () => {
    setIsLoadingShopData(true);
    try {
      const [productRows, purchaseResult] = await Promise.all([
        getStoreProducts(),
        getShopRecentPurchases(),
      ]);
      setProducts(productRows);
      if (purchaseResult.success) {
        setRecentPurchases(purchaseResult.data);
        setRoomTimezone(purchaseResult.roomTimezone);
      } else {
        setRecentPurchases([]);
        toast(purchaseResult.error, "danger");
      }
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : "店舗の商品・会計履歴を読み込めませんでした",
        "danger",
      );
    } finally {
      setIsLoadingShopData(false);
    }
  }, []);

  useEffect(() => {
    void loadShopData();
  }, [loadShopData]);

  const activeProducts = useMemo(
    () =>
      products
        .filter((product) => product.status === "active")
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [products],
  );

  const currentStep =
    STEPS.find((item) => item.key === stage)?.number ?? STEPS[0].number;

  async function lookUpPaymentCode(code: string) {
    const normalized = code.trim();
    if (!normalized) return;

    setLookupError(null);
    setIsLookingUp(true);
    try {
      const result = await lookupPlayerPaymentCode(normalized);
      if (!result.success) {
        setLookupError(result.error);
        return;
      }

      setPaymentCode(normalized);
      setPlayer(result.data);
      setSelectedProduct(null);
      setIdempotencyKey("");
      setPaymentError(null);
      setStage("player");
    } catch (error) {
      setLookupError(
        error instanceof Error ? error.message : "プレイヤーを確認できませんでした",
      );
    } finally {
      setIsLookingUp(false);
    }
  }

  function submitManualCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{8}$/.test(manualCode)) {
      setLookupError("受付コードは8桁の数字で入力してください");
      return;
    }
    void lookUpPaymentCode(manualCode);
  }

  function handleScannedValue(value: string) {
    void lookUpPaymentCode(value);
  }

  function chooseProduct(product: StoreProduct) {
    if (!player || product.status !== "active") return;
    if (product.stockQuantity !== null && product.stockQuantity <= 0) return;
    if (!isQuoteProduct(product) && player.balance < product.pricePoints) return;

    setSelectedProduct(product);
    setQuotePointsInput("");
    setIdempotencyKey(globalThis.crypto.randomUUID());
    setPaymentError(null);
    setStage("confirm");
  }

  async function completePurchase() {
    if (
      !player ||
      !selectedProduct ||
      !paymentCode ||
      !idempotencyKey ||
      isCompleting ||
      selectedPrice === null
    ) {
      return;
    }

    setPaymentError(null);
    setIsCompleting(true);
    try {
      const result = await completePointPurchase({
        paymentCode,
        productId: selectedProduct.id,
        expectedPricePoints: selectedPrice,
        idempotencyKey,
      });

      if (!result.success) {
        setPaymentError(result.error);
        return;
      }

      setReceipt(result.data);
      setStage("success");
      await loadShopData();
    } catch (error) {
      setPaymentError(
        error instanceof Error ? error.message : "決済を完了できませんでした",
      );
    } finally {
      setIsCompleting(false);
    }
  }

  function resetCheckout() {
    setStage("scan");
    setManualCode("");
    setPaymentCode("");
    setPlayer(null);
    setSelectedProduct(null);
    setQuotePointsInput("");
    setIdempotencyKey("");
    setReceipt(null);
    setLookupError(null);
    setPaymentError(null);
    setGrantOpen(false);
    setGrantPoints("");
    setGrantReason("");
    setGrantIdempotencyKey("");
  }

  function openGrant() {
    setGrantPoints("");
    setGrantReason("");
    setGrantIdempotencyKey(globalThis.crypto.randomUUID());
    setGrantOpen(true);
  }

  async function submitGrant() {
    if (!player || !paymentCode || !grantIdempotencyKey || isGranting) return;
    const points = Number(grantPoints);

    if (!Number.isInteger(points) || points < 1) {
      toast("付与ポイントは1以上の整数で入力してください", "warning");
      return;
    }
    if (!grantReason.trim()) {
      toast("付与理由を入力してください", "warning");
      return;
    }

    setIsGranting(true);
    try {
      const result = await grantPointsFromPaymentCode({
        paymentCode,
        points,
        note: grantReason.trim(),
        idempotencyKey: grantIdempotencyKey,
      });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }

      toast(
        `${result.data.playerName}さんへ${points.toLocaleString()}ptを付与しました`,
        "success",
      );
      resetCheckout();
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "ポイント付与に失敗しました",
        "danger",
      );
    } finally {
      setIsGranting(false);
    }
  }

  async function submitVoid() {
    if (!voidTarget || !voidReason.trim() || isVoiding) return;
    setIsVoiding(true);
    const result = await voidPointPurchase({
      purchaseId: voidTarget.id,
      reason: voidReason.trim(),
    });
    setIsVoiding(false);
    if (!result.success) {
      toast(result.error, "danger");
      return;
    }
    toast(`${result.data.refundedPoints.toLocaleString()}ptを返却しました`, "success");
    setVoidTarget(null);
    setVoidReason("");
    await loadShopData();
  }

  // 固定価格の商品は商品の価格、要見積りの商品は入力した見積り額（未入力・不正なら null）。
  const selectedPrice = selectedProduct
    ? isQuoteProduct(selectedProduct)
      ? parseQuotePoints(quotePointsInput)
      : selectedProduct.pricePoints
    : null;
  const quoteExceedsBalance =
    player !== null && selectedPrice !== null && selectedPrice > player.balance;
  const balanceAfter =
    player && selectedPrice !== null ? player.balance - selectedPrice : null;

  return (
    <PageContainer>
      <PageHeader
        title="QR会計"
        description="プレイヤーのQRコードを読み取り、店舗サービスをポイントで決済します"
      />

      <ol
        className="mb-6 grid grid-cols-5 gap-2 lg:gap-4"
        aria-label="会計の進行状況"
      >
        {STEPS.map((item) => {
          const complete = item.number < currentStep;
          const active = item.number === currentStep;
          return (
            <li
              key={item.key}
              className="min-w-0 text-center"
              aria-current={active ? "step" : undefined}
            >
              <div
                className="mx-auto flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-black"
                style={{
                  background: complete || active ? "var(--accent)" : "transparent",
                  borderColor: complete || active ? "var(--accent)" : "var(--surface-5)",
                  color: complete || active ? "#000000" : "var(--ink-4)",
                }}
              >
                {complete ? "✓" : item.number}
              </div>
              <span
                className="mt-1 block break-words text-[10px] font-bold"
                style={{ color: active ? "var(--ink-1)" : "var(--ink-4)" }}
              >
                {item.label}
              </span>
            </li>
          );
        })}
      </ol>

      {stage === "scan" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:items-start">
          <div className="min-w-0 lg:max-w-[640px]">
            <QrCodeScanner
              active={!isLookingUp}
              onScan={handleScannedValue}
            />
          </div>

          <div className="min-w-0 space-y-4 rounded-[4px] border border-[color:var(--line)] bg-[color:var(--surface-1)] p-4 sm:p-5">
            <div className="flex items-center gap-3" aria-hidden="true">
              <div className="h-px flex-1 bg-[color:var(--line)]" />
              <span className="text-[12px] font-bold text-[color:var(--ink-3)]">
                受付コードで確認
              </span>
              <div className="h-px flex-1 bg-[color:var(--line)]" />
            </div>

            <form onSubmit={submitManualCode} noValidate>
              <label
                htmlFor="payment-code"
                className="mb-2 block text-[14px] font-bold text-[color:var(--ink-1)]"
              >
                8桁の受付コード
              </label>
              <div className="flex gap-2">
                <Input
                  id="payment-code"
                  type="text"
                  value={manualCode}
                  onChange={(event) => {
                    setManualCode(normalizePaymentCodeInput(event.target.value));
                    setLookupError(null);
                  }}
                  inputMode="numeric"
                  enterKeyHint="done"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  pattern="[0-9]*"
                  placeholder="12345678"
                  className="min-w-0 flex-1 text-center font-mono tracking-[0.22em]"
                  aria-describedby="payment-code-help"
                  disabled={isLookingUp}
                />
                {/* 8桁未満でも送信させ、submitManualCode の検証メッセージを出す（disabled だと Enter でも無反応になる）。 */}
                <Button
                  type="submit"
                  className="shrink-0"
                  disabled={isLookingUp}
                >
                  {isLookingUp ? "確認中..." : "確認"}
                </Button>
              </div>
              <div
                id="payment-code-help"
                className="mt-2 flex items-start justify-between gap-3 text-[12px] leading-5 text-[color:var(--ink-3)]"
              >
                <span>全角数字・貼り付けにも対応しています</span>
                <span className="shrink-0 tabular-nums" aria-live="polite">
                  {manualCode.length}/8
                </span>
              </div>
            </form>

            {lookupError && (
              <Alert tone="danger" title="プレイヤーを確認できません">
                <p>{lookupError}</p>
              </Alert>
            )}

            <RecentPurchases
              purchases={recentPurchases}
              timezone={roomTimezone}
              isLoading={isLoadingShopData}
              onVoid={(purchase) => {
                setVoidTarget(purchase);
                setVoidReason("");
              }}
            />
          </div>
        </div>
      )}

      {stage === "player" && player && (
        <div className="mx-auto max-w-[760px] space-y-4">
          <Card className="border-[color:var(--line)] !p-5">
            <p className="text-[11px] font-black tracking-[0.12em] text-[color:var(--accent-ink)]">
              PLAYER
            </p>
            <h2 data-no-translate className="mt-2 break-words text-[24px] font-black text-[color:var(--ink)]">
              {player.playerName}
            </h2>
            <div className="mt-5 rounded-[8px] bg-[color:var(--surface-4)] p-4">
              <p className="text-[11px] font-bold text-[color:var(--ink-3)]">利用可能残高</p>
              <p className="mt-1 text-[32px] font-black tabular-nums text-[color:var(--ink)]">
                {player.balance.toLocaleString()}
                <span className="ml-1 text-[14px] text-[color:var(--ink-3)]">pt</span>
              </p>
            </div>
            <p className="mt-3 text-[11px] text-[color:var(--ink-4)]">
              QR有効期限: {formatDateTime(player.expiresAt, roomTimezone)}
            </p>
          </Card>

          <Alert tone="info" title="プレイヤーを確認してください">
            <p>画面を提示したご本人であることを確認してから会計へ進んでください。</p>
          </Alert>

          <Button
            type="button"
            size="lg"
            fullWidth
            onClick={() => setStage("product")}
          >
            このプレイヤーで会計
          </Button>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            onClick={openGrant}
          >
            このプレイヤーへポイント付与
          </Button>
          <Button type="button" variant="ghost" fullWidth onClick={resetCheckout}>
            別のプレイヤーを読み取る
          </Button>
        </div>
      )}

      {stage === "product" && player && (
        <div className="space-y-5">
          <CompactPlayerCard player={player} onGrant={openGrant} />

          <div>
            <h2 className="text-[18px] font-bold text-[color:var(--ink-1)]">
              商品・サービスを選択
            </h2>
            <p className="mt-1 text-[12px] text-[color:var(--ink-3)]">
              タップすると決済内容の確認へ進みます
            </p>
          </div>

          {isLoadingShopData ? (
            <Card className="border-[color:var(--line)] py-10 text-center">
              <p className="text-[13px] text-[color:var(--ink-3)]">商品を読み込んでいます...</p>
            </Card>
          ) : activeProducts.length === 0 ? (
            <Card className="border-[color:var(--line)] py-8 text-center">
              <p className="text-[15px] font-bold text-[color:var(--ink-1)]">
                公開中の商品がありません
              </p>
              <Link
                href="/shop/products"
                className="mt-3 inline-flex text-[13px] font-bold text-[color:var(--accent-ink)] underline"
              >
                商品管理で登録する
              </Link>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {activeProducts.map((product) => {
                const outOfStock =
                  product.stockQuantity !== null && product.stockQuantity <= 0;
                const isQuote = isQuoteProduct(product);
                const insufficient = !isQuote && player.balance < product.pricePoints;
                const disabled = outOfStock || insufficient;

                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => chooseProduct(product)}
                    disabled={disabled}
                    data-allow-wrap="true"
                    className="w-full rounded-[8px] border border-[color:var(--line)] bg-transparent p-4 text-left transition-colors hover:border-[color:var(--accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] disabled:cursor-not-allowed disabled:opacity-55"
                    aria-label={`${product.name}、${isQuote ? "要見積り" : `${product.pricePoints.toLocaleString()}ポイント`}${
                      outOfStock
                        ? "、在庫切れ"
                        : insufficient
                          ? "、残高不足"
                          : "を選択"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusTag tone={categoryTone(product.category)}>
                            {CATEGORY_LABEL[product.category] ?? "その他"}
                          </StatusTag>
                          {outOfStock && (
                            <StatusTag tone="danger">在庫切れ</StatusTag>
                          )}
                          {insufficient && !outOfStock && (
                            <StatusTag tone="warning">残高不足</StatusTag>
                          )}
                        </div>
                        <h3 className="mt-2 break-words text-[16px] font-bold text-[color:var(--ink-1)]">
                          {product.name}
                        </h3>
                        {product.description && (
                          <p className="mt-1 whitespace-pre-wrap text-[12px] leading-5 text-[color:var(--ink-3)]">
                            {product.description}
                          </p>
                        )}
                      </div>
                      {isQuote ? (
                        <div className="shrink-0 text-right">
                          <p className="text-[15px] font-black text-[color:var(--ink)]">要見積り</p>
                          <p className="text-[11px] font-bold text-[color:var(--ink-3)]">金額は次の画面で入力</p>
                        </div>
                      ) : (
                        <div className="shrink-0 text-right">
                          <p className="text-[21px] font-black tabular-nums text-[color:var(--ink)]">
                            {product.pricePoints.toLocaleString()}
                          </p>
                          <p className="text-[11px] font-bold text-[color:var(--ink-3)]">pt</p>
                        </div>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[color:var(--line)] pt-3 text-[11px]">
                      <span className="text-[color:var(--ink-3)]">
                        在庫:{" "}
                        {product.stockQuantity === null
                          ? "無制限"
                          : `${product.stockQuantity.toLocaleString()}件`}
                      </span>
                      {insufficient && (
                        <span className="font-bold text-[color:var(--tone-danger-ink)]">
                          {`あと ${(
                            product.pricePoints - player.balance
                          ).toLocaleString()}pt`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            fullWidth
            onClick={() => setStage("player")}
          >
            プレイヤー確認へ戻る
          </Button>
        </div>
      )}

      {stage === "confirm" && player && selectedProduct && (
        <div className="mx-auto max-w-[760px] space-y-4">
          <Card className="border-[color:var(--line)] !p-0 overflow-hidden">
            <div className="border-b border-[color:var(--line)] p-4">
              <p className="text-[11px] font-bold text-[color:var(--ink-3)]">プレイヤー</p>
              <p data-no-translate className="mt-1 text-[18px] font-black text-[color:var(--ink)]">
                {player.playerName}
              </p>
            </div>
            <div className="border-b border-[color:var(--line)] p-4">
              <p className="text-[11px] font-bold text-[color:var(--ink-3)]">商品・サービス</p>
              <p className="mt-1 text-[16px] font-bold text-[color:var(--ink-1)]">
                {selectedProduct.name}
              </p>
            </div>
            <dl className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[13px] text-[color:var(--ink-3)]">現在の残高</dt>
                <dd className="font-bold tabular-nums text-[color:var(--ink-1)]">
                  {player.balance.toLocaleString()} pt
                </dd>
              </div>
              {isQuoteProduct(selectedProduct) && (
                <div>
                  <label htmlFor="quote-points" className="text-[13px] font-bold text-[color:var(--ink-1)]">
                    お見積り額（pt）
                  </label>
                  <Input
                    id="quote-points"
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={quotePointsInput}
                    onChange={(event) => {
                      setQuotePointsInput(event.target.value);
                      setIdempotencyKey(globalThis.crypto.randomUUID());
                      setPaymentError(null);
                    }}
                    placeholder="プレイヤーと決めたポイント数"
                    disabled={isCompleting}
                    className="mt-1"
                  />
                  <p className="mt-1 text-[11px] text-[color:var(--ink-3)]">
                    希望日や内容をプレイヤーと相談して決めた金額を、ポイントで入力してください
                  </p>
                  {quoteExceedsBalance && (
                    <p className="mt-1 text-[12px] font-bold text-[color:var(--tone-danger-ink)]">
                      {`ポイントが不足しています（不足 ${((selectedPrice ?? 0) - player.balance).toLocaleString()}pt）`}
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-[13px] text-[color:var(--ink-3)]">お支払い</dt>
                <dd className="text-[20px] font-black tabular-nums text-[color:var(--accent-ink)]">
                  {selectedPrice === null ? "- pt" : `-${selectedPrice.toLocaleString()} pt`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-[color:var(--line)] pt-3">
                <dt className="text-[14px] font-bold text-[color:var(--ink-1)]">
                  決済後残高
                </dt>
                <dd className="text-[24px] font-black tabular-nums text-[color:var(--ink)]">
                  {(balanceAfter ?? 0).toLocaleString()} pt
                </dd>
              </div>
            </dl>
          </Card>

          <Alert tone="warning" title="決済内容をご確認ください">
            <p>
              「決済を確定」を押すとポイントを即時に差し引きます。このQRコードは再利用できません。
            </p>
          </Alert>

          {paymentError && (
            <Alert tone="danger" title="決済を完了できません">
              <p>{paymentError}</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={resetCheckout}
                disabled={isCompleting}
              >
                新しいQRを読み取る
              </Button>
            </Alert>
          )}

          <Button
            type="button"
            size="lg"
            fullWidth
            onClick={completePurchase}
            disabled={isCompleting || selectedPrice === null || quoteExceedsBalance}
          >
            {isCompleting
              ? "決済処理中..."
              : selectedPrice === null
                ? "お見積り額を入力してください"
                : `${selectedPrice.toLocaleString()}ptで決済を確定`}
          </Button>
          <Button
            type="button"
            variant="ghost"
            fullWidth
            onClick={() => {
              if (!isCompleting) {
                setPaymentError(null);
                setStage("product");
              }
            }}
            disabled={isCompleting}
          >
            商品選択へ戻る
          </Button>
        </div>
      )}

      {stage === "success" && receipt && (
        <div className="mx-auto max-w-[760px] space-y-4">
          <Card className="border-[#00963c] !p-6 text-center">
            <div
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#00963c] text-[32px] font-black text-white"
              aria-hidden="true"
            >
              ✓
            </div>
            <p
              className="mt-4 text-[12px] font-black tracking-[0.14em] text-[color:var(--success-ink)]"
              role="status"
              aria-live="polite"
            >
              PAYMENT COMPLETE
            </p>
            <h2 className="mt-2 text-[24px] font-black text-[color:var(--ink)]">
              決済が完了しました
            </h2>

            <dl className="mt-6 space-y-3 rounded-[3px] bg-[color:var(--surface-4)] p-4 text-left">
              <div className="flex items-start justify-between gap-4">
                <dt className="shrink-0 text-[12px] text-[color:var(--ink-3)]">プレイヤー</dt>
                <dd data-no-translate className="break-words text-right text-[14px] font-bold text-[color:var(--ink)]">
                  {receipt.playerName}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="shrink-0 text-[12px] text-[color:var(--ink-3)]">商品</dt>
                <dd className="break-words text-right text-[14px] font-bold text-[color:var(--ink)]">
                  {receipt.productName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[12px] text-[color:var(--ink-3)]">利用ポイント</dt>
                <dd className="text-[18px] font-black tabular-nums text-[color:var(--accent-ink)]">
                  {receipt.pointsUsed.toLocaleString()} pt
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-[color:var(--surface-5)] pt-3">
                <dt className="text-[13px] font-bold text-[color:var(--ink-1)]">残高</dt>
                <dd className="text-[22px] font-black tabular-nums text-[color:var(--ink)]">
                  {receipt.balanceAfter.toLocaleString()} pt
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-[11px] text-[color:var(--ink-4)]">
              {formatDateTime(receipt.purchasedAt, roomTimezone)}
            </p>
            <p className="mt-1 break-all text-[10px] text-[color:var(--line-strong)]">
              決済ID: {receipt.purchaseId}
            </p>
          </Card>

          <Button type="button" size="lg" fullWidth onClick={resetCheckout}>
            次の会計を始める
          </Button>
        </div>
      )}

      <Modal
        open={Boolean(voidTarget)}
        onClose={() => {
          if (!isVoiding) {
            setVoidTarget(null);
            setVoidReason("");
          }
        }}
        title="誤決済を取り消す"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={() => setVoidTarget(null)} disabled={isVoiding}>
              戻る
            </Button>
            <Button type="button" variant="danger" onClick={submitVoid} disabled={isVoiding || !voidReason.trim()}>
              {isVoiding ? "返却中..." : "ポイントを返却して取消"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[3px] bg-[color:var(--surface-4)] p-3">
            <p className="text-[11px] text-[color:var(--ink-3)]">対象決済</p>
            <p className="mt-1 font-bold text-[color:var(--ink)]">
              <span data-no-translate>{voidTarget?.player.screenName}</span> / {voidTarget?.productName}
            </p>
            <p className="mt-1 text-[13px] font-black text-[color:var(--tone-danger-ink)]">
              {voidTarget?.pointsUsed.toLocaleString()}ptを返却
            </p>
          </div>
          <div>
            <label htmlFor="shop-void-reason" className="mb-1 block text-[14px] font-bold text-[color:var(--ink-1)]">
              取消理由 <span className="text-[#E8192C]">*</span>
            </label>
            <Textarea
              id="shop-void-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              maxLength={300}
              placeholder="例: 商品選択を誤ったため"
              disabled={isVoiding}
            />
          </div>
          <p className="text-[12px] leading-5 text-[color:var(--ink-3)]">
            ポイントと在庫は即時に戻ります。取消操作は監査履歴に残ります。
          </p>
        </div>
      </Modal>

      <Modal
        open={grantOpen}
        onClose={() => {
          if (!isGranting) setGrantOpen(false);
        }}
        title="ポイントを手動付与"
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setGrantOpen(false)}
              disabled={isGranting}
            >
              キャンセル
            </Button>
            <Button
              type="button"
              onClick={submitGrant}
              disabled={isGranting}
            >
              {isGranting ? "付与中..." : "残高へ付与"}
            </Button>
          </>
        }
      >
        <div className="mb-4 rounded-[3px] bg-[color:var(--surface-4)] p-3">
          <p className="text-[11px] text-[color:var(--ink-3)]">対象プレイヤー</p>
          <p data-no-translate className="mt-1 text-[16px] font-bold text-[color:var(--ink)]">
            {player?.playerName ?? "-"}
          </p>
        </div>

        <div className="mb-4">
          <label
            htmlFor="grant-points"
            className="mb-1 block text-[14px] font-bold text-[color:var(--ink-1)]"
          >
            付与ポイント <span className="text-[#dc1e32]">*</span>
          </label>
          <Input
            id="grant-points"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={grantPoints}
            onChange={(event) => setGrantPoints(event.target.value)}
            placeholder="例: 1000"
            disabled={isGranting}
          />
        </div>

        <div className="mb-4">
          <label
            htmlFor="grant-reason"
            className="mb-1 block text-[14px] font-bold text-[color:var(--ink-1)]"
          >
            付与理由 <span className="text-[#dc1e32]">*</span>
          </label>
          <Textarea
            id="grant-reason"
            value={grantReason}
            onChange={(event) => setGrantReason(event.target.value)}
            maxLength={200}
            placeholder="例: 来店キャンペーン特典"
            disabled={isGranting}
          />
          <p className="mt-1 text-[12px] text-[color:var(--ink-4)]">
            確定するとプレイヤー残高へ即時反映されます
          </p>
        </div>
      </Modal>
    </PageContainer>
  );
}

function CompactPlayerCard({
  player,
  onGrant,
}: {
  player: PlayerPayment;
  onGrant: () => void;
}) {
  return (
    <Card className="border-[color:var(--line)] !p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p data-no-translate className="truncate text-[15px] font-bold text-[color:var(--ink-1)]">
            {player.playerName}
          </p>
          <p className="mt-0.5 text-[12px] text-[color:var(--ink-3)]">
            残高{" "}
            <strong className="font-black tabular-nums text-[color:var(--ink)]">
              {player.balance.toLocaleString()} pt
            </strong>
          </p>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={onGrant}>
          ポイント付与
        </Button>
      </div>
    </Card>
  );
}

function RecentPurchases({
  purchases,
  timezone,
  isLoading,
  onVoid,
}: {
  purchases: RecentPurchase[];
  timezone: string | null;
  isLoading: boolean;
  onVoid: (purchase: RecentPurchase) => void;
}) {
  return (
    <section className="pt-3" aria-labelledby="recent-purchases-title">
      <h2
        id="recent-purchases-title"
        className="text-[16px] font-bold text-[color:var(--ink-1)]"
      >
        直近の会計
      </h2>
      {isLoading ? (
        <p className="py-4 text-[12px] text-[color:var(--ink-3)]">読み込み中...</p>
      ) : purchases.length === 0 ? (
        <p className="py-4 text-[12px] text-[color:var(--ink-4)]">会計履歴はありません</p>
      ) : (
        <div className="mt-2 divide-y divide-[color:var(--line)] rounded-[3px] border border-[color:var(--line)]">
          {purchases.map((purchase) => (
            <div
              key={purchase.id}
              className="flex flex-wrap items-start justify-between gap-3 p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold text-[color:var(--ink-1)]">
                  {purchase.productName}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[color:var(--ink-3)]">
                  <span data-no-translate>{purchase.player.screenName}</span> ·{" "}
                  {formatDateTime(purchase.purchasedAt, timezone)}
                </p>
              </div>
              <div className="ml-auto shrink-0 text-right">
                <p className="text-[13px] font-black tabular-nums text-[color:var(--ink)]">
                  {purchase.pointsUsed.toLocaleString()} pt
                </p>
                {purchase.status === "voided" && (
                  <StatusTag tone="neutral">取消済み</StatusTag>
                )}
                {purchase.status === "completed" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    className="mt-1"
                    onClick={() => onVoid(purchase)}
                  >
                    誤決済を取消
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
