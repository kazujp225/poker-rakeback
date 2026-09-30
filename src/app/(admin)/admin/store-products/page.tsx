"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag } from "@/components/ui/status-tag";
import { Button } from "@/components/ui/button";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import {
  FieldHelp,
  FieldLabel,
  FormRow,
  Input,
  Select,
  Textarea,
} from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { getRooms } from "@/lib/actions/master";
import {
  adminCreateStoreProducts,
  adminDeleteStoreProduct,
  adminUpdateStoreProduct,
  adminUpdateStoreProductStatus,
  getStoreProducts,
} from "@/lib/actions/store-products";

type Product = Awaited<ReturnType<typeof getStoreProducts>>[number];
type Room = Awaited<ReturnType<typeof getRooms>>[number];
type ProductCategory = "lodging" | "meal" | "other";
type ProductStatus = "active" | "archived";
type PriceType = "fixed" | "quote";
type TargetMode = "all" | "selected";

type ProductFormState = {
  name: string;
  description: string;
  priceType: PriceType;
  pricePoints: string;
  stockQuantity: string;
  category: ProductCategory;
  status: ProductStatus;
  sortOrder: string;
};

const EMPTY_FORM: ProductFormState = {
  name: "",
  description: "",
  priceType: "fixed",
  pricePoints: "1000",
  stockQuantity: "",
  category: "meal",
  status: "active",
  sortOrder: "10",
};

const CATEGORY_LABEL: Record<string, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

const ALL_ROOMS = "all";

export default function AdminStoreProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [roomFilter, setRoomFilter] = useState<string>(ALL_ROOMS);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [targetMode, setTargetMode] = useState<TargetMode>("all");
  const [targetRoomIds, setTargetRoomIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const [statusTarget, setStatusTarget] = useState<{ product: Product; nextStatus: ProductStatus } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [productData, roomData] = await Promise.all([getStoreProducts(), getRooms()]);
      setProducts(productData);
      setRooms(roomData);
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "商品を読み込めませんでした",
        "danger",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, { roomName: string; products: Product[] }>();
    for (const product of products) {
      if (roomFilter !== ALL_ROOMS && product.room.id !== roomFilter) continue;
      const current = map.get(product.room.id);
      if (current) current.products.push(product);
      else {
        map.set(product.room.id, {
          roomName: product.room.name,
          products: [product],
        });
      }
    }
    return Array.from(map.entries());
  }, [products, roomFilter]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    // 店舗で絞り込み中なら、その店舗への追加を初期値にする。
    if (roomFilter !== ALL_ROOMS) {
      setTargetMode("selected");
      setTargetRoomIds([roomFilter]);
    } else {
      setTargetMode("all");
      setTargetRoomIds([]);
    }
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      name: product.name,
      description: product.description ?? "",
      priceType: product.priceType === "quote" ? "quote" : "fixed",
      pricePoints: product.priceType === "quote" ? "" : String(product.pricePoints),
      stockQuantity: product.stockQuantity === null ? "" : String(product.stockQuantity),
      category: product.category as ProductCategory,
      status: product.status as ProductStatus,
      sortOrder: String(product.sortOrder),
    });
    setFormOpen(true);
  }

  function closeForm() {
    if (isSaving) return;
    setFormOpen(false);
    setEditing(null);
  }

  function toggleTargetRoom(roomId: string) {
    setTargetRoomIds((current) =>
      current.includes(roomId) ? current.filter((id) => id !== roomId) : [...current, roomId],
    );
  }

  async function saveProduct() {
    const pricePoints = Number(form.pricePoints);
    const sortOrder = Number(form.sortOrder);
    const stockQuantity = form.stockQuantity.trim() === "" ? null : Number(form.stockQuantity);

    if (!form.name.trim()) {
      toast("商品名を入力してください", "warning");
      return;
    }
    if (form.priceType === "fixed" && (form.pricePoints.trim() === "" || !Number.isInteger(pricePoints) || pricePoints < 1)) {
      toast("価格は1以上の整数で入力してください", "warning");
      return;
    }
    if (form.sortOrder.trim() === "" || !Number.isInteger(sortOrder) || sortOrder < 0) {
      toast("表示順は0以上の整数で入力してください", "warning");
      return;
    }
    if (stockQuantity !== null && (!Number.isInteger(stockQuantity) || stockQuantity < 0)) {
      toast("在庫数は0以上の整数、または空欄にしてください", "warning");
      return;
    }
    if (!editing && targetMode === "selected" && targetRoomIds.length === 0) {
      toast("追加する店舗を選んでください", "warning");
      return;
    }

    const input = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      priceType: form.priceType,
      pricePoints: form.priceType === "quote" ? 0 : pricePoints,
      stockQuantity,
      category: form.category,
      status: form.status,
      sortOrder,
    };

    setIsSaving(true);
    try {
      if (editing) {
        const result = await adminUpdateStoreProduct(editing.id, input);
        if (!result.success) {
          toast(result.error, "danger");
          return;
        }
        toast("商品を更新しました", "success");
      } else {
        const result = await adminCreateStoreProducts(
          targetMode === "all" ? { target: "all" } : { target: "selected", roomIds: targetRoomIds },
          input,
        );
        if (!result.success) {
          toast(result.error, "danger");
          return;
        }
        toast(`${result.data.count}店舗に商品を追加しました`, "success");
      }
      setFormOpen(false);
      setEditing(null);
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品の保存に失敗しました", "danger");
    } finally {
      setIsSaving(false);
    }
  }

  async function changeProductStatus() {
    if (!statusTarget) return;
    const { product, nextStatus } = statusTarget;
    setStatusTarget(null);
    try {
      const result = await adminUpdateStoreProductStatus(product.id, nextStatus);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        nextStatus === "active"
          ? `${product.name} を再公開しました`
          : `${product.name} の公開を停止しました`,
        nextStatus === "active" ? "success" : "info",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "公開状態の変更に失敗しました", "danger");
    }
  }

  async function removeProduct() {
    if (!deleteTarget) return;
    const product = deleteTarget;
    setDeleteTarget(null);
    try {
      const result = await adminDeleteStoreProduct(product.id);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        result.data.mode === "hidden"
          ? `${product.name} を削除しました（決済履歴は残しています）`
          : `${product.name} を削除しました`,
        "success",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品の削除に失敗しました", "danger");
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="店舗商品一覧"
        description="各店舗がQR会計で提供する商品を、全店舗または店舗を選んで追加・編集・削除できます"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              更新
            </Button>
            <Button onClick={openCreate} disabled={loading || rooms.length === 0}>
              ＋ 商品を追加
            </Button>
          </div>
        }
      />

      <Card className="mb-4 !p-4">
        <FieldLabel>表示する店舗</FieldLabel>
        <Select
          aria-label="表示する店舗"
          value={roomFilter}
          onChange={(event) => setRoomFilter(event.target.value)}
          disabled={loading}
        >
          <option value={ALL_ROOMS}>すべての店舗</option>
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}（{room.country.name}）
            </option>
          ))}
        </Select>
      </Card>

      {loading ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          読み込み中...
        </Card>
      ) : grouped.length === 0 ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          登録商品はありません
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map(([roomId, group]) => (
            <section key={roomId}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[16px] font-bold text-[color:var(--ink-1)]">
                  {group.roomName}
                </h2>
                <span className="text-[11px] text-[color:var(--ink-4)]">
                  {`${group.products.length}商品`}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {group.products.map((product) => {
                  const active = product.status === "active";
                  return (
                    <Card key={product.id} className={`!p-0 overflow-hidden ${active ? "" : "opacity-75"}`}>
                      <div className="p-4">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <StatusTag tone={active ? "success" : "neutral"}>
                            {active ? "公開中" : "停止中"}
                          </StatusTag>
                          <StatusTag tone="info">
                            {CATEGORY_LABEL[product.category] ?? "その他"}
                          </StatusTag>
                          {product.stockQuantity === 0 && (
                            <StatusTag tone="danger">在庫切れ</StatusTag>
                          )}
                        </div>
                        <h3 className="font-bold text-[color:var(--ink-1)]">{product.name}</h3>
                        {product.description && (
                          <p className="mt-1 line-clamp-2 text-[12px] text-[color:var(--ink-3)]">
                            {product.description}
                          </p>
                        )}
                        <div className="mt-3 flex items-end justify-between">
                          <span className="text-[11px] text-[color:var(--ink-4)]">
                            在庫 {product.stockQuantity === null ? "無制限" : product.stockQuantity}
                          </span>
                          {product.priceType === "quote" ? (
                            <span className="text-[15px] font-bold text-[color:var(--ink-1)]">要見積り</span>
                          ) : (
                            <span className="text-[18px] font-bold tabular-nums text-[color:var(--ink-1)]">
                              {product.pricePoints.toLocaleString()}
                              <span className="ml-1 text-[10px] text-[color:var(--ink-4)]">pt</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-3 border-t border-[color:var(--line)]">
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-w-0 rounded-none border-r border-[color:var(--line)] px-2"
                          onClick={() => openEdit(product)}
                        >
                          編集
                        </Button>
                        <Button
                          type="button"
                          variant={active ? "ghost" : "secondary"}
                          className="min-w-0 rounded-none border-r border-[color:var(--line)] px-2"
                          onClick={() => setStatusTarget({ product, nextStatus: active ? "archived" : "active" })}
                        >
                          {active ? "公開を停止" : "再公開"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-w-0 rounded-none border-0 px-2 text-[color:var(--danger-ink)]"
                          onClick={() => setDeleteTarget(product)}
                        >
                          削除
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={closeForm}
        title={editing ? "商品を編集" : "商品を追加"}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={closeForm} disabled={isSaving}>
              キャンセル
            </Button>
            <Button onClick={saveProduct} disabled={isSaving}>
              {isSaving ? "保存中..." : editing ? "保存" : "追加"}
            </Button>
          </>
        }
      >
        {editing ? (
          <FormRow>
            <FieldLabel>店舗</FieldLabel>
            <p className="text-[14px] font-bold text-[color:var(--ink-1)]">{editing.room.name}</p>
          </FormRow>
        ) : (
          <FormRow>
            <FieldLabel required>追加する店舗</FieldLabel>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="追加する店舗">
              <Button
                type="button"
                variant={targetMode === "all" ? "primary" : "secondary"}
                aria-pressed={targetMode === "all"}
                onClick={() => setTargetMode("all")}
                disabled={isSaving}
              >
                {`全店舗（${rooms.length}店舗）`}
              </Button>
              <Button
                type="button"
                variant={targetMode === "selected" ? "primary" : "secondary"}
                aria-pressed={targetMode === "selected"}
                onClick={() => setTargetMode("selected")}
                disabled={isSaving}
              >
                店舗を選ぶ
              </Button>
            </div>
            {targetMode === "selected" && (
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-[3px] border border-[color:var(--line)] p-2">
                {rooms.map((room) => (
                  <label key={room.id} className="flex cursor-pointer items-center gap-2 px-1 py-1 text-[13px] text-[color:var(--ink-1)]">
                    <input
                      type="checkbox"
                      checked={targetRoomIds.includes(room.id)}
                      onChange={() => toggleTargetRoom(room.id)}
                      disabled={isSaving}
                    />
                    <span>{room.name}（{room.country.name}）</span>
                  </label>
                ))}
              </div>
            )}
            <FieldHelp>
              {targetMode === "all"
                ? "有効なすべての店舗に、同じ内容の商品を追加します"
                : `${targetRoomIds.length}店舗を選択中。選んだ店舗それぞれに、同じ内容の商品を追加します`}
            </FieldHelp>
          </FormRow>
        )}

        <FormRow>
          <FieldLabel required>商品・サービス名</FieldLabel>
          <Input
            value={form.name}
            maxLength={120}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="例: デラックスルーム 1泊"
            disabled={isSaving}
          />
        </FormRow>

        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea
            value={form.description}
            maxLength={500}
            onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
            placeholder="利用条件やサービス内容を入力"
            disabled={isSaving}
          />
          <FieldHelp>{form.description.length}/500文字</FieldHelp>
        </FormRow>

        <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>カテゴリ</FieldLabel>
            <Select
              value={form.category}
              onChange={(event) =>
                setForm((current) => ({ ...current, category: event.target.value as ProductCategory }))
              }
              disabled={isSaving}
            >
              <option value="lodging">宿泊</option>
              <option value="meal">食事</option>
              <option value="other">その他</option>
            </Select>
          </FormRow>

          <FormRow>
            <FieldLabel required>価格の決め方</FieldLabel>
            <Select
              aria-label="価格の決め方"
              value={form.priceType}
              onChange={(event) =>
                setForm((current) => ({ ...current, priceType: event.target.value as PriceType }))
              }
              disabled={isSaving}
            >
              <option value="fixed">価格を決める</option>
              <option value="quote">要見積り（要相談）</option>
            </Select>
          </FormRow>

          {form.priceType === "fixed" ? (
            <FormRow>
              <FieldLabel required>価格（pt）</FieldLabel>
              <Input
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={form.pricePoints}
                onChange={(event) => setForm((current) => ({ ...current, pricePoints: event.target.value }))}
                disabled={isSaving}
              />
            </FormRow>
          ) : (
            <FormRow>
              <FieldLabel>価格</FieldLabel>
              <FieldHelp>
                プレイヤーには「要見積り」と表示されます。希望日などを相談して決めた金額を、QR会計のときに店舗が入力します
              </FieldHelp>
            </FormRow>
          )}

          <FormRow>
            <FieldLabel>在庫数</FieldLabel>
            <Input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={form.stockQuantity}
              onChange={(event) => setForm((current) => ({ ...current, stockQuantity: event.target.value }))}
              placeholder="空欄なら無制限"
              disabled={isSaving}
            />
            <FieldHelp>空欄にすると在庫数を制限しません</FieldHelp>
          </FormRow>

          <FormRow>
            <FieldLabel required>表示順</FieldLabel>
            <Input
              type="number"
              min={0}
              max={9999}
              step={1}
              inputMode="numeric"
              value={form.sortOrder}
              onChange={(event) => setForm((current) => ({ ...current, sortOrder: event.target.value }))}
              disabled={isSaving}
            />
          </FormRow>
        </div>

        <FormRow>
          <FieldLabel required>公開状態</FieldLabel>
          <Select
            value={form.status}
            onChange={(event) =>
              setForm((current) => ({ ...current, status: event.target.value as ProductStatus }))
            }
            disabled={isSaving}
          >
            <option value="active">公開中</option>
            <option value="archived">公開停止</option>
          </Select>
          <FieldHelp>公開中の商品だけがQR会計の商品一覧に表示されます</FieldHelp>
        </FormRow>
      </Modal>

      <ConfirmModal
        open={statusTarget !== null}
        onClose={() => setStatusTarget(null)}
        onConfirm={changeProductStatus}
        title={statusTarget?.nextStatus === "active" ? "商品を再公開しますか？" : "商品の公開を停止しますか？"}
        description={
          statusTarget?.nextStatus === "active"
            ? `${statusTarget?.product.room.name ?? ""}の「${statusTarget?.product.name ?? ""}」をQR会計の商品一覧に戻します。`
            : `${statusTarget?.product.room.name ?? ""}の「${statusTarget?.product.name ?? ""}」をQR会計の商品一覧から非表示にします。過去の利用履歴は残ります。`
        }
        confirmLabel={statusTarget?.nextStatus === "active" ? "再公開する" : "公開を停止"}
        confirmVariant={statusTarget?.nextStatus === "active" ? "primary" : "danger"}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeProduct}
        title="商品を削除しますか？"
        description={`${deleteTarget?.room.name ?? ""}の「${deleteTarget?.name ?? ""}」を削除します。元に戻せません。決済に使われた商品は、決済履歴を残したまま一覧とQR会計から消えます。`}
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
