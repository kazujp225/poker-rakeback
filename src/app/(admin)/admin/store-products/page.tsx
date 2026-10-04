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
import { ImagePicker, uploadImageFile } from "@/components/ui/image-picker";
import { getRooms } from "@/lib/actions/master";
import {
  adminCreateStoreProducts,
  adminDeleteStoreProduct,
  adminDeleteStoreProductGroup,
  adminSaveStoreProductGroup,
  adminUpdateStoreProductGroupStatus,
  adminUpdateStoreProductStatus,
  getStoreProducts,
} from "@/lib/actions/store-products";
import { groupStoreProducts, storeNamesLabel, type StoreProductGroup } from "@/lib/store-products/group";

type Product = Awaited<ReturnType<typeof getStoreProducts>>[number];
type Room = Awaited<ReturnType<typeof getRooms>>[number];
type ProductCategory = "lodging" | "meal" | "other";
type ProductStatus = "active" | "archived";
type PriceType = "fixed" | "quote";
type TargetMode = "all" | "selected";
type ProductGroup = StoreProductGroup<Product>;

type ProductFormState = {
  name: string;
  description: string;
  imageUrl: string;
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
  imageUrl: "",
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
  // 編集中の商品（全店舗分をまとめた1つの商品）
  const [editing, setEditing] = useState<ProductGroup | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  // 選んだ写真は保存時にアップロードする（キャンセル時に不要な画像を残さないため）。
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [targetMode, setTargetMode] = useState<TargetMode>("all");
  const [targetRoomIds, setTargetRoomIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // まとめ操作（商品の全店舗分）と、店舗ごとの操作（1店舗分）の確認対象
  const [statusTarget, setStatusTarget] = useState<{ group: ProductGroup; products: Product[]; nextStatus: ProductStatus } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ group: ProductGroup; products: Product[] } | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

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

  // 同じ内容で複数店舗に作った商品は、1つの商品としてまとめて表示する。
  const groups = useMemo(() => {
    const all = groupStoreProducts(products);
    return roomFilter === ALL_ROOMS
      ? all
      : all.filter((group) => group.products.some((product) => product.room.id === roomFilter));
  }, [products, roomFilter]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setImageFile(null);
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

  function openEdit(group: ProductGroup) {
    const product = group.first;
    const groupRoomIds = group.products.map((item) => item.room.id);
    setEditing(group);
    setForm({
      name: product.name,
      description: product.description ?? "",
      imageUrl: product.imageUrl ?? "",
      priceType: product.priceType === "quote" ? "quote" : "fixed",
      pricePoints: product.priceType === "quote" ? "" : String(product.pricePoints),
      stockQuantity: product.stockQuantity === null ? "" : String(product.stockQuantity),
      category: product.category as ProductCategory,
      status: product.status as ProductStatus,
      sortOrder: String(product.sortOrder),
    });
    setImageFile(null);
    const coversAllRooms = rooms.length > 0 && rooms.every((room) => groupRoomIds.includes(room.id));
    setTargetMode(coversAllRooms ? "all" : "selected");
    setTargetRoomIds(groupRoomIds);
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
    if (targetMode === "selected" && targetRoomIds.length === 0) {
      toast("対象の店舗を選んでください", "warning");
      return;
    }

    setIsSaving(true);
    try {
      const imageUrl = imageFile ? await uploadImageFile(imageFile) : form.imageUrl;
      const input = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        imageUrl,
        priceType: form.priceType,
        pricePoints: form.priceType === "quote" ? 0 : pricePoints,
        stockQuantity,
        category: form.category,
        status: form.status,
        sortOrder,
      };
      if (editing) {
        const result = await adminSaveStoreProductGroup(
          editing.products.map((product) => product.id),
          targetMode === "all" ? { target: "all" } : { target: "selected", roomIds: targetRoomIds },
          input,
        );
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
      setImageFile(null);
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品の保存に失敗しました", "danger");
    } finally {
      setIsSaving(false);
    }
  }

  async function changeProductStatus() {
    if (!statusTarget) return;
    const { group, products: targets, nextStatus } = statusTarget;
    setStatusTarget(null);
    try {
      const result = targets.length === 1
        ? await adminUpdateStoreProductStatus(targets[0].id, nextStatus)
        : await adminUpdateStoreProductGroupStatus(targets.map((product) => product.id), nextStatus);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(
        nextStatus === "active"
          ? `${group.first.name} を再公開しました`
          : `${group.first.name} の公開を停止しました`,
        nextStatus === "active" ? "success" : "info",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "公開状態の変更に失敗しました", "danger");
    }
  }

  async function removeProduct() {
    if (!deleteTarget) return;
    const { group, products: targets } = deleteTarget;
    setDeleteTarget(null);
    try {
      const result = targets.length === 1
        ? await adminDeleteStoreProduct(targets[0].id)
        : await adminDeleteStoreProductGroup(targets.map((product) => product.id));
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      const keptHistory = "mode" in result.data ? result.data.mode === "hidden" : result.data.hidden > 0;
      toast(
        keptHistory
          ? `${group.first.name} を削除しました（決済履歴は残しています）`
          : `${group.first.name} を削除しました`,
        "success",
      );
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : "商品の削除に失敗しました", "danger");
    }
  }

  function targetLabel(targets: Product[]) {
    return targets.length === 1 ? targets[0].room.name : storeNamesLabel(targets.map((product) => product.room.name), rooms.length);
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
      ) : groups.length === 0 ? (
        <Card className="py-10 text-center text-[13px] text-[color:var(--ink-3)]">
          登録商品はありません
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => {
            const product = group.first;
            const activeCount = group.products.filter((item) => item.status === "active").length;
            const allActive = activeCount === group.products.length;
            const noneActive = activeCount === 0;
            const stocks = new Set(group.products.map((item) => item.stockQuantity));
            const expanded = expandedKey === group.key;
            return (
              <Card key={group.key} className={`!p-0 flex flex-col overflow-hidden ${noneActive ? "opacity-75" : ""}`}>
                <div className="flex-1 p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <StatusTag tone={allActive ? "success" : noneActive ? "neutral" : "warning"}>
                      {allActive ? "公開中" : noneActive ? "停止中" : `一部停止（${group.products.length - activeCount}店舗）`}
                    </StatusTag>
                    <StatusTag tone="info">
                      {CATEGORY_LABEL[product.category] ?? "その他"}
                    </StatusTag>
                    {group.products.some((item) => item.stockQuantity === 0) && (
                      <StatusTag tone="danger">在庫切れあり</StatusTag>
                    )}
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 break-words font-bold text-[color:var(--ink-1)]">{product.name}</h3>
                    {product.priceType === "quote" ? (
                      <span className="shrink-0 text-[15px] font-bold text-[color:var(--ink-1)]">要見積り</span>
                    ) : (
                      <span className="shrink-0 text-[18px] font-bold tabular-nums text-[color:var(--ink-1)]">
                        {product.pricePoints.toLocaleString()}
                        <span className="ml-1 text-[10px] text-[color:var(--ink-4)]">pt</span>
                      </span>
                    )}
                  </div>
                  {product.description && (
                    <p className="mt-1 line-clamp-2 text-[12px] text-[color:var(--ink-3)]">
                      {product.description}
                    </p>
                  )}
                  <dl className="mt-3 space-y-1 text-[12px]">
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-[color:var(--ink-4)]">対象店舗</dt>
                      <dd className="min-w-0 font-bold text-[color:var(--ink-2)]">{targetLabel(group.products)}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-[color:var(--ink-4)]">在庫</dt>
                      <dd className="text-[color:var(--ink-2)]">
                        {stocks.size > 1
                          ? "店舗ごとに異なる"
                          : product.stockQuantity === null ? "無制限" : product.stockQuantity.toLocaleString()}
                      </dd>
                    </div>
                  </dl>
                  {group.products.length > 1 && (
                    <button
                      type="button"
                      className="mt-2 text-[12px] font-bold text-[color:var(--accent-ink)] underline-offset-2 hover:underline"
                      aria-expanded={expanded}
                      onClick={() => setExpandedKey(expanded ? null : group.key)}
                    >
                      {expanded ? "店舗ごとの表示を閉じる" : `店舗ごとに見る（${group.products.length}店舗）`}
                    </button>
                  )}
                  {expanded && (
                    <ul className="mt-2 divide-y divide-[color:var(--line)] rounded-[3px] border border-[color:var(--line)]">
                      {group.products.map((item) => {
                        const itemActive = item.status === "active";
                        return (
                          <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                            <span className="min-w-0 truncate text-[color:var(--ink-1)]">{item.room.name}</span>
                            <span className="flex shrink-0 items-center gap-2">
                              <StatusTag tone={itemActive ? "success" : "neutral"}>{itemActive ? "公開中" : "停止中"}</StatusTag>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={`${item.room.name}の${itemActive ? "公開を停止" : "再公開"}`}
                                onClick={() => setStatusTarget({ group, products: [item], nextStatus: itemActive ? "archived" : "active" })}
                              >
                                {itemActive ? "停止" : "再公開"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-[color:var(--danger-ink)]"
                                aria-label={`${item.room.name}の商品を削除`}
                                onClick={() => setDeleteTarget({ group, products: [item] })}
                              >
                                削除
                              </Button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                <div className="grid grid-cols-3 border-t border-[color:var(--line)]">
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-w-0 rounded-none border-r border-[color:var(--line)] px-2"
                    onClick={() => openEdit(group)}
                  >
                    編集
                  </Button>
                  <Button
                    type="button"
                    variant={noneActive ? "secondary" : "ghost"}
                    className="min-w-0 rounded-none border-r border-[color:var(--line)] px-2"
                    onClick={() => setStatusTarget({ group, products: group.products, nextStatus: noneActive ? "active" : "archived" })}
                  >
                    {noneActive ? "再公開" : "公開を停止"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-w-0 rounded-none border-0 px-2 text-[color:var(--danger-ink)]"
                    onClick={() => setDeleteTarget({ group, products: group.products })}
                  >
                    削除
                  </Button>
                </div>
              </Card>
            );
          })}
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
        <FormRow>
          <FieldLabel required>{editing ? "対象の店舗" : "追加する店舗"}</FieldLabel>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={editing ? "対象の店舗" : "追加する店舗"}>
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
            {editing
              ? targetMode === "all"
                ? "有効なすべての店舗の商品を、まとめて同じ内容にします"
                : `${targetRoomIds.length}店舗を選択中。選んだ店舗の商品をまとめて同じ内容にします。外した店舗の商品は削除し、足した店舗には追加します`
              : targetMode === "all"
                ? "有効なすべての店舗に、同じ内容の商品を追加します"
                : `${targetRoomIds.length}店舗を選択中。選んだ店舗それぞれに、同じ内容の商品を追加します`}
          </FieldHelp>
        </FormRow>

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

        <ImagePicker
          label="商品写真"
          hint="JPEG・PNG・WebP / 最大10MB。プレイヤーの「使う」画面に表示されます"
          value={form.imageUrl}
          file={imageFile}
          disabled={isSaving}
          height="h-40"
          onFileSelect={setImageFile}
          onRemove={() => {
            setImageFile(null);
            setForm((current) => ({ ...current, imageUrl: "" }));
          }}
        />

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
          statusTarget
            ? statusTarget.nextStatus === "active"
              ? `「${statusTarget.group.first.name}」を、${targetLabel(statusTarget.products)}のQR会計の商品一覧に戻します。`
              : `「${statusTarget.group.first.name}」を、${targetLabel(statusTarget.products)}のQR会計の商品一覧から非表示にします。過去の利用履歴は残ります。`
            : ""
        }
        confirmLabel={statusTarget?.nextStatus === "active" ? "再公開する" : "公開を停止"}
        confirmVariant={statusTarget?.nextStatus === "active" ? "primary" : "danger"}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removeProduct}
        title="商品を削除しますか？"
        description={
          deleteTarget
            ? `「${deleteTarget.group.first.name}」を、${targetLabel(deleteTarget.products)}から削除します。元に戻せません。決済に使われた商品は、決済履歴を残したまま一覧とQR会計から消えます。`
            : ""
        }
        confirmLabel="削除する"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
