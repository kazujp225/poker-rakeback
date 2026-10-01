"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmModal } from "@/components/ui/modal";
import { FieldHelp, FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { StatusTag } from "@/components/ui/status-tag";
import { toast } from "@/components/ui/toaster";
import { getStoreProducts } from "@/lib/actions/store-products";
import { adminPurchaseForManagedPlayer } from "@/lib/actions/point-payments";

type Product = Awaited<ReturnType<typeof getStoreProducts>>[number];

const CATEGORY_LABEL: Record<string, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

function parsePoints(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const points = Number(trimmed);
  return points >= 1 && points <= 100_000_000 ? points : null;
}

function newKey() {
  return globalThis.crypto.randomUUID();
}

/**
 * 管理者が稼働を管理する代行プレイヤー（VIP）のポイントを、管理者が代わりに使うパネル。
 * 店舗と商品を選び、確認してから決済する。要見積りの商品は見積り額を入力する。
 */
export function AdminPointUse({
  playerId,
  playerName,
  balance,
  onPurchased,
}: {
  playerId: string;
  playerName: string;
  balance: number;
  onPurchased: () => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [roomId, setRoomId] = useState("");
  const [productId, setProductId] = useState("");
  const [quoteInput, setQuoteInput] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  // 決済直後は、画面全体の読み直しを待たずに決済後の残高を出す。
  const [shownBalance, setShownBalance] = useState(balance);

  useEffect(() => {
    setShownBalance(balance);
  }, [balance]);

  // 決済後の読み直しでは「読み込み中」を出さず、表示中の一覧をそのまま差し替える。
  const load = useCallback(async ({ quiet = false }: { quiet?: boolean } = {}) => {
    if (!quiet) setLoading(true);
    try {
      const data = await getStoreProducts();
      setProducts(
        data.filter(
          (product) =>
            product.status === "active" &&
            (product.stockQuantity === null || product.stockQuantity > 0),
        ),
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品を読み込めませんでした", "danger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rooms = useMemo(() => {
    const map = new Map<string, string>();
    for (const product of products) map.set(product.room.id, product.room.name);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [products]);

  const roomProducts = useMemo(
    () => products.filter((product) => product.room.id === roomId),
    [products, roomId],
  );
  const selected = roomProducts.find((product) => product.id === productId) ?? null;
  const isQuote = selected?.priceType === "quote";
  const price = selected ? (isQuote ? parsePoints(quoteInput) : selected.pricePoints) : null;
  const insufficient = price !== null && price > shownBalance;

  function chooseRoom(nextRoomId: string) {
    setRoomId(nextRoomId);
    setProductId("");
    setQuoteInput("");
    setIdempotencyKey(newKey());
  }

  function chooseProduct(nextProductId: string) {
    setProductId(nextProductId);
    setQuoteInput("");
    setIdempotencyKey(newKey());
  }

  async function pay() {
    setConfirmOpen(false);
    if (!selected || price === null || isPaying) return;
    setIsPaying(true);
    try {
      const result = await adminPurchaseForManagedPlayer({
        playerId,
        productId: selected.id,
        expectedPricePoints: price,
        idempotencyKey,
      });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        `${result.data.productName}を${result.data.pointsUsed.toLocaleString()}ptで決済しました（残高 ${result.data.balanceAfter.toLocaleString()}pt）`,
        "success",
      );
      setProductId("");
      setQuoteInput("");
      setIdempotencyKey(newKey());
      setShownBalance(result.data.balanceAfter);
      onPurchased();
      await load({ quiet: true });
    } catch (error) {
      toast(error instanceof Error ? error.message : "決済に失敗しました", "danger");
    } finally {
      setIsPaying(false);
    }
  }

  return (
    <>
      <SectionHeader title="ポイントを使う（代行）" />
      <Card>
        <p className="mb-4 text-[12px] text-[color:var(--ink-3)]">
          代行プレイヤーのポイントで、店舗の商品を管理者が代わりに決済します。決済は「ポイント決済履歴」に記録され、取り消し（返却）もできます。
        </p>
        <div className="mb-4 flex items-baseline gap-2">
          <span className="text-[12px] text-[color:var(--ink-4)]">使えるポイント</span>
          <span className="text-[20px] font-bold tabular-nums text-[color:var(--ink-1)]">
            {shownBalance.toLocaleString()}pt
          </span>
        </div>

        {loading ? (
          <p className="text-[13px] text-[color:var(--ink-3)]">商品を読み込み中...</p>
        ) : rooms.length === 0 ? (
          <p className="text-[13px] text-[color:var(--ink-3)]">公開中の商品がありません。「店舗商品」で商品を追加してください。</p>
        ) : (
          <>
            <FormRow>
              <FieldLabel required>店舗</FieldLabel>
              <Select
                aria-label="ポイントを使う店舗"
                value={roomId}
                onChange={(event) => chooseRoom(event.target.value)}
                disabled={isPaying}
              >
                <option value="">店舗を選んでください</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </Select>
            </FormRow>

            {roomId && (
              <FormRow>
                <FieldLabel required>商品</FieldLabel>
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="使う商品">
                  {roomProducts.map((product) => {
                    const checked = product.id === productId;
                    const productIsQuote = product.priceType === "quote";
                    const short = !productIsQuote && product.pricePoints > shownBalance;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => chooseProduct(product.id)}
                        disabled={isPaying}
                        className={`flex items-start justify-between gap-3 rounded-[3px] border p-3 text-left transition-colors ${
                          checked
                            ? "border-[color:var(--accent)] bg-[color:var(--tone-warning-bg)]"
                            : "border-[color:var(--line)] hover:border-[color:var(--accent)]"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <StatusTag tone="info">{CATEGORY_LABEL[product.category] ?? "その他"}</StatusTag>
                            {short && <StatusTag tone="warning">残高不足</StatusTag>}
                          </span>
                          <span className="mt-1 block break-words text-[14px] font-bold text-[color:var(--ink-1)]">
                            {product.name}
                          </span>
                        </span>
                        <span className="shrink-0 text-[15px] font-bold tabular-nums text-[color:var(--ink-1)]">
                          {productIsQuote ? "要見積り" : `${product.pricePoints.toLocaleString()}pt`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </FormRow>
            )}

            {selected && isQuote && (
              <FormRow>
                <FieldLabel required>お見積り額（pt）</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  aria-label="お見積り額（pt）"
                  value={quoteInput}
                  onChange={(event) => {
                    setQuoteInput(event.target.value);
                    setIdempotencyKey(newKey());
                  }}
                  placeholder="相談して決めたポイント数"
                  disabled={isPaying}
                />
                <FieldHelp>希望日や内容を相談して決めた金額を、ポイントで入力してください</FieldHelp>
              </FormRow>
            )}

            {selected && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] pt-4">
                <div className="text-[13px] text-[color:var(--ink-2)]">
                  {price === null ? (
                    "お見積り額を入力してください"
                  ) : insufficient ? (
                    <span className="font-bold text-[color:var(--tone-danger-ink)]">
                      {`ポイントが不足しています（不足 ${(price - shownBalance).toLocaleString()}pt）`}
                    </span>
                  ) : (
                    `決済後の残高 ${(shownBalance - price).toLocaleString()}pt`
                  )}
                </div>
                <Button
                  onClick={() => setConfirmOpen(true)}
                  disabled={isPaying || price === null || insufficient}
                >
                  {isPaying ? "決済中..." : price === null ? "決済する" : `${price.toLocaleString()}ptで決済する`}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={pay}
        title="代行で決済しますか？"
        description={
          selected && price !== null
            ? `${playerName}さんのポイントから${price.toLocaleString()}ptを差し引き、${selected.room.name}の「${selected.name}」を決済します。`
            : ""
        }
        confirmLabel="決済する"
      />
    </>
  );
}
