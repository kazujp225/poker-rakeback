"use client";

import { useState, useEffect, useCallback } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { createAdmin, getAdmins, resetAdminPassword, deleteAdmin } from "@/lib/actions/admin-users";

type AdminRow = {
  id: string;
  email: string;
  name: string;
  status: string;
  createdAt: Date;
};

export default function AdminAdminsPage() {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState<{ name: string; password: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminRow | null>(null);

  const loadData = useCallback(async () => {
    const data = await getAdmins();
    setAdmins(data as AdminRow[]);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleCreate() {
    if (!name.trim() || !email.trim()) {
      toast("氏名とメールを入力してください", "warning");
      return;
    }
    setLoading(true);
    try {
      const result = await createAdmin({ email: email.trim(), name: name.trim() });
      if (!result.success) {
        toast(result.error, "warning");
        setLoading(false);
        return;
      }
      setGenerated({ name: name.trim(), password: result.data.initialPassword });
      toast("管理者を作成しました", "success");
      setAddOpen(false);
      setName("");
      setEmail("");
      await loadData();
    } catch {
      toast("作成に失敗しました", "warning");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(admin: AdminRow) {
    const result = await resetAdminPassword(admin.id);
    if (!result.success) {
      toast(result.error, "danger");
      return;
    }
    setGenerated({ name: admin.name, password: result.data.newPassword });
    toast("パスワードをリセットしました", "success");
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setLoading(true);
    try {
      const result = await deleteAdmin(deleteTarget.id);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(`${deleteTarget.name} を削除しました`, "success");
      setDeleteTarget(null);
      await loadData();
    } catch {
      toast("削除に失敗しました", "warning");
    } finally {
      setLoading(false);
    }
  }

  function formatDate(d: Date | string) {
    const date = typeof d === "string" ? new Date(d) : d;
    return date.toLocaleDateString("ja-JP");
  }

  return (
    <PageContainer>
      <PageHeader
        title="管理者アカウント"
        description="管理者の作成・パスワードリセット・削除"
        actions={<Button onClick={() => setAddOpen(true)}>＋ 管理者を追加</Button>}
      />

      {generated && (
        <div className="mb-4">
          <Alert tone="success" title={`パスワードを発行しました: ${generated.name}`}>
            <div className="text-[14px] text-[color:var(--ink-1)] mt-1">
              パスワード:
              <span className="font-mono font-bold ml-2 px-2 py-0.5 bg-transparent rounded border border-[color:var(--surface-5)]">
                {generated.password}
              </span>
            </div>
            <p className="text-[12px] text-[color:var(--ink-3)] mt-2">
              この画面を閉じると再表示できません。本人に安全に共有してください。
            </p>
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={() => setGenerated(null)}>閉じる</Button>
            </div>
          </Alert>
        </div>
      )}

      <DataTable paginated stickyActions>
        <THead>
          <TR>
            <TH>氏名</TH>
            <TH>メール</TH>
            <TH>ステータス</TH>
            <TH>登録日</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {admins.length === 0 && <EmptyRow colSpan={5} />}
          {admins.map((a) => (
            <TR key={a.id}>
              <TD className="font-bold text-[color:var(--ink-1)] whitespace-nowrap">{a.name}</TD>
              <TD className="text-[12px]">{a.email}</TD>
              <TD>
                {a.status === "active" ? (
                  <StatusTag tone="success">有効</StatusTag>
                ) : (
                  <StatusTag tone="neutral">停止中</StatusTag>
                )}
              </TD>
              <TD className="text-[12px] whitespace-nowrap">{formatDate(a.createdAt)}</TD>
              <TD className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="whitespace-nowrap"
                    onClick={() => handleResetPassword(a)}
                  >
                    PW再発行
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    className="whitespace-nowrap"
                    onClick={() => setDeleteTarget(a)}
                  >
                    削除
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      {/* 管理者追加モーダル */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="管理者を追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>キャンセル</Button>
            <Button onClick={handleCreate} disabled={loading}>
              {loading ? "作成中..." : "作成（PW発行）"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>氏名</FieldLabel>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例: 管理者 太郎" />
        </FormRow>
        <FormRow>
          <FieldLabel required>メール</FieldLabel>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" />
        </FormRow>
      </Modal>

      {/* 削除確認モーダル */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="管理者を削除"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>キャンセル</Button>
            <Button variant="danger" onClick={handleDelete} disabled={loading}>
              {loading ? "削除中..." : "削除する"}
            </Button>
          </>
        }
      >
        <div className="text-[14px] leading-6">
          <p>
            <span className="font-bold text-[color:var(--ink-1)]">{deleteTarget?.name}</span>
            <span className="text-[color:var(--ink-3)] ml-2">({deleteTarget?.email})</span>
          </p>
          <p className="mt-3 text-[color:var(--danger-ink)] font-bold">この操作は取り消せません。本当に削除しますか？</p>
        </div>
      </Modal>
    </PageContainer>
  );
}
