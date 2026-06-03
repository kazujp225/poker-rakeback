"use client";

import { useEffect, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { ExchangeMenu } from "@/generated/prisma/client";
import {
  getAdminExchangeMenus,
  createExchangeMenu,
  updateExchangeMenu,
} from "@/lib/actions/exchange";

type MenuCategory = "lodging" | "meal" | "other";

export default function AdminExchangeMenusPage() {
  const { state } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const [menus, setMenus] = useState<ExchangeMenu[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editing, setEditing] = useState<ExchangeMenu | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ExchangeMenu | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [pricePoints, setPricePoints] = useState<number>(1000);
  const [category, setCategory] = useState<MenuCategory>("lodging");
  const [sortOrder, setSortOrder] = useState<number>(1);

  async function loadMenus() {
    setIsLoading(true);
    try {
      const data = await getAdminExchangeMenus();
      setMenus(data);
    } catch (error) {
      toast(error instanceof Error ? error.message : "読み込みに失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadMenus();
  }, []);

  function resetForm() {
    setName("");
    setDescription("");
    setPricePoints(1000);
    setCategory("lodging");
    setSortOrder(1);
  }

  function openAdd() {
    resetForm();
    setSortOrder(menus.length + 1);
    setAddOpen(true);
  }

  function openEdit(menu: ExchangeMenu) {
    setEditing(menu);
    setName(menu.name);
    setDescription(menu.description ?? "");
    setPricePoints(menu.pricePoints);
    setCategory(menu.category as MenuCategory);
    setSortOrder(menu.sortOrder);
  }

  async function addMenu() {
    if (!name.trim() || pricePoints <= 0) {
      toast("名称・ポイント価格を入力してください", "warning");
      return;
    }
    const result = await createExchangeMenu({
      name: name.trim(),
      description: description.trim() || undefined,
      pricePoints,
      category,
      sortOrder,
      status: "active",
    });
    if (result.success) {
      toast("メニューを追加しました", "success");
      setAddOpen(false);
      resetForm();
      await loadMenus();
    } else {
      toast(result.error || "追加に失敗しました", "danger");
    }
  }

  async function saveEdit() {
    if (!editing) return;
    if (!name.trim() || pricePoints <= 0) {
      toast("名称・ポイント価格を入力してください", "warning");
      return;
    }
    const result = await updateExchangeMenu(editing.id, {
      name: name.trim(),
      description: description.trim() || undefined,
      pricePoints,
      category,
      sortOrder,
      status: editing.status as "active" | "archived",
    });
    if (result.success) {
      toast("メニューを更新しました", "success");
      setEditing(null);
      resetForm();
      await loadMenus();
    } else {
      toast(result.error || "更新に失敗しました", "danger");
    }
  }

  async function archive(menu: ExchangeMenu) {
    const result = await updateExchangeMenu(menu.id, {
      name: menu.name,
      description: menu.description || undefined,
      pricePoints: menu.pricePoints,
      category: menu.category as any,
      sortOrder: menu.sortOrder,
      status: "archived",
    });
    if (result.success) {
      toast(`${menu.name} をアーカイブしました`, "info");
      setArchiveTarget(null);
      await loadMenus();
    } else {
      toast(result.error || "アーカイブに失敗しました", "danger");
    }
  }

  async function restore(menu: ExchangeMenu) {
    const result = await updateExchangeMenu(menu.id, {
      name: menu.name,
      description: menu.description || undefined,
      pricePoints: menu.pricePoints,
      category: menu.category as any,
      sortOrder: menu.sortOrder,
      status: "active",
    });
    if (result.success) {
      toast(`${menu.name} を復帰しました`, "success");
      await loadMenus();
    } else {
      toast(result.error || "復帰に失敗しました", "danger");
    }
  }

  const sortedMenus = [...menus].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <PageContainer>
      <PageHeader
        title="交換メニュー管理"
        description="宿泊・食事などの交換メニューを管理します"
        actions={<Button onClick={openAdd}>＋ メニューを追加</Button>}
      />

      <DataTable>
        <THead>
          <TR>
            <TH className="w-12 text-right">順</TH>
            <TH>名称</TH>
            <TH>カテゴリ</TH>
            <TH className="text-right">価格(pt)</TH>
            <TH>ステータス</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {sortedMenus.length === 0 && <EmptyRow colSpan={6} />}
          {sortedMenus.map((m) => (
            <TR key={m.id}>
              <TD className="text-right text-[12px] text-[#6B7280]">{m.sortOrder}</TD>
              <TD>
                <div className="font-bold text-[#E5E7EB]">{m.name}</div>
                <div className="text-[12px] text-[#6B7280]">{m.description ?? ""}</div>
              </TD>
              <TD>
                {m.category === "lodging" && <StatusTag tone="info">宿泊</StatusTag>}
                {m.category === "meal" && <StatusTag tone="success">食事</StatusTag>}
                {m.category === "other" && <StatusTag tone="neutral">その他</StatusTag>}
              </TD>
              <TD className="text-right tabular-nums font-bold">
                {m.pricePoints.toLocaleString()}
              </TD>
              <TD>
                {m.status === "active" ? (
                  <StatusTag tone="success">有効</StatusTag>
                ) : (
                  <StatusTag tone="neutral">アーカイブ</StatusTag>
                )}
              </TD>
              <TD className="text-right">
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(m)}>
                    編集
                  </Button>
                  {m.status === "active" ? (
                    <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(m)} title="アーカイブ">
                      <span className="text-[16px]">&#x1F5D1;&#xFE0E;</span>
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => restore(m)}>
                      復帰
                    </Button>
                  )}
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      <Modal
        open={addOpen || editing !== null}
        onClose={() => {
          setAddOpen(false);
          setEditing(null);
          resetForm();
        }}
        title={editing ? "メニューを編集" : "メニューを追加"}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setAddOpen(false);
                setEditing(null);
                resetForm();
              }}
            >
              キャンセル
            </Button>
            <Button onClick={editing ? saveEdit : addMenu}>
              {editing ? "保存" : "追加"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>名称</FieldLabel>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </FormRow>
        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </FormRow>
        <div className="grid grid-cols-2 gap-3">
          <FormRow>
            <FieldLabel required>カテゴリ</FieldLabel>
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value as MenuCategory)}
            >
              <option value="lodging">宿泊</option>
              <option value="meal">食事</option>
              <option value="other">その他</option>
            </Select>
          </FormRow>
          <FormRow>
            <FieldLabel required>表示順</FieldLabel>
            <Input
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
            />
          </FormRow>
        </div>
        <FormRow>
          <FieldLabel required>価格（pt）</FieldLabel>
          <Input
            type="number"
            min={1}
            value={pricePoints}
            onChange={(e) => setPricePoints(Number(e.target.value))}
          />
        </FormRow>
      </Modal>

      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archive(archiveTarget)}
        title="メニューをアーカイブしますか？"
        description={`${archiveTarget?.name ?? ""} を非表示にします。新規の交換申請対象から外れます。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
