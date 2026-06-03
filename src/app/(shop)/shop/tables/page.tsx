"use client";

import { useEffect, useMemo, useState } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ConfirmModal, Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import type { PokerTable } from "@/generated/prisma/client";
import {
  createTable,
  getTables,
  updateTable,
  archiveTable,
} from "@/lib/actions/master";

export default function ShopTablesPage() {
  const { state } = useMockStore();
  const [tables, setTables] = useState<PokerTable[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<PokerTable | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<PokerTable | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<PokerTable | null>(null);
  const [form, setForm] = useState({ name: "", seatCount: 9 });

  if (state.auth.role !== "shop_staff") return null;
  const roomId = state.auth.roomId;

  async function loadTables() {
    setIsLoading(true);
    try {
      const data = await getTables(roomId);
      setTables(data);
    } catch (error) {
      toast("テーブル情報の取得に失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (roomId) {
      loadTables();
    }
  }, [roomId]);

  const sortedTables = useMemo(() => {
    return [...tables].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [tables]);

  function openCreate() {
    setForm({ name: "", seatCount: 9 });
    setCreateOpen(true);
  }

  async function submitCreate() {
    const name = form.name.trim();
    if (!name) {
      toast("テーブル名を入力してください", "warning");
      return;
    }
    if (form.seatCount <= 0 || form.seatCount > 20) {
      toast("席数は1〜20の範囲で指定してください", "warning");
      return;
    }
    const maxOrder = tables.reduce((m, t) => Math.max(m, t.sortOrder), 0);
    const result = await createTable({
      roomId,
      name,
      seatCount: form.seatCount,
      sortOrder: maxOrder + 1,
    });
    if (result.success) {
      toast("テーブルを追加しました", "success");
      setCreateOpen(false);
      await loadTables();
    } else {
      toast(result.error || "テーブル追加に失敗しました", "danger");
    }
  }

  function openEdit(t: PokerTable) {
    setEditTarget(t);
    setForm({ name: t.name, seatCount: t.seatCount });
  }

  async function submitEdit() {
    if (!editTarget) return;
    const name = form.name.trim();
    if (!name) {
      toast("テーブル名を入力してください", "warning");
      return;
    }
    if (form.seatCount <= 0 || form.seatCount > 20) {
      toast("席数は1〜20の範囲で指定してください", "warning");
      return;
    }
    const result = await updateTable(editTarget.id, roomId, {
      name,
      seatCount: form.seatCount,
    });
    if (result.success) {
      toast("テーブル情報を更新しました", "success");
      setEditTarget(null);
      await loadTables();
    } else {
      toast(result.error || "テーブル更新に失敗しました", "danger");
    }
  }

  async function submitArchive() {
    if (!archiveTarget) return;
    const result = await archiveTable(archiveTarget.id, roomId);
    if (result.success) {
      toast("テーブルをアーカイブしました", "info");
      setArchiveTarget(null);
      await loadTables();
    } else {
      toast(result.error || "アーカイブに失敗しました", "danger");
    }
  }

  async function submitRestore() {
    if (!restoreTarget) return;
    const result = await updateTable(restoreTarget.id, roomId, {
      status: "active",
    });
    if (result.success) {
      toast("テーブルを復帰しました", "success");
      setRestoreTarget(null);
      await loadTables();
    } else {
      toast(result.error || "復帰に失敗しました", "danger");
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="テーブルマスタ"
        description="自店舗のテーブル情報を管理します"
        actions={
          <Button size="sm" onClick={openCreate}>
            ＋ テーブル追加
          </Button>
        }
      />

      {isLoading ? (
        <Card>
          <p className="text-[14px] text-[#6B7280]">読み込み中...</p>
        </Card>
      ) : sortedTables.length === 0 ? (
        <Card>
          <p className="text-[14px] text-[#6B7280]">テーブルがまだありません。右上から追加してください。</p>
        </Card>
      ) : (
        <DataTable>
          <THead>
            <TR>
              <TH>表示順</TH>
              <TH>名称</TH>
              <TH>席数</TH>
              <TH>状態</TH>
              <TH className="text-right">操作</TH>
            </TR>
          </THead>
          <TBody>
            {sortedTables.map((t) => (
              <TR key={t.id}>
                <TD className="tabular-nums">{t.sortOrder}</TD>
                <TD className="font-bold text-[#E5E7EB]">{t.name}</TD>
                <TD className="tabular-nums">{t.seatCount}</TD>
                <TD>
                  {t.status === "active" ? (
                    <StatusTag tone="success">稼働中</StatusTag>
                  ) : (
                    <StatusTag tone="neutral">アーカイブ</StatusTag>
                  )}
                </TD>
                <TD className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => openEdit(t)}>
                      編集
                    </Button>
                    {t.status === "active" ? (
                      <Button size="sm" variant="danger" onClick={() => setArchiveTarget(t)} title="アーカイブ">
                        <span className="text-[16px]">&#x1F5D1;&#xFE0E;</span>
                      </Button>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => setRestoreTarget(t)}>
                        復帰
                      </Button>
                    )}
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="テーブル追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>キャンセル</Button>
            <Button onClick={submitCreate}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>テーブル名</FieldLabel>
          <Input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="例: Table 4"
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>席数</FieldLabel>
          <Input
            type="number"
            min={1}
            max={20}
            value={form.seatCount}
            onChange={(e) => setForm((f) => ({ ...f, seatCount: Number(e.target.value) }))}
          />
        </FormRow>
      </Modal>

      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="テーブル編集"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditTarget(null)}>キャンセル</Button>
            <Button onClick={submitEdit}>保存</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>テーブル名</FieldLabel>
          <Input
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>席数</FieldLabel>
          <Input
            type="number"
            min={1}
            max={20}
            value={form.seatCount}
            onChange={(e) => setForm((f) => ({ ...f, seatCount: Number(e.target.value) }))}
          />
        </FormRow>
      </Modal>

      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={submitArchive}
        title="テーブルをアーカイブしますか？"
        description={`「${archiveTarget?.name ?? ""}」をアーカイブ状態にします。ダッシュボードから非表示になります。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
      <ConfirmModal
        open={restoreTarget !== null}
        onClose={() => setRestoreTarget(null)}
        onConfirm={submitRestore}
        title="テーブルを復帰しますか？"
        description={`「${restoreTarget?.name ?? ""}」を再び稼働中にします。`}
        confirmLabel="復帰"
        confirmVariant="primary"
      />
    </PageContainer>
  );
}
