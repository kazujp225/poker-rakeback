"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { createAdmin, getAdmins, resetAdminPassword, setAdminPassword, deleteAdmin } from "@/lib/actions/admin-users";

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
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const loadVersion = useRef(0);
  const processingRef = useRef(false);
  const canOperate = !loading && !isLoading && !loadError;
  const [generated, setGenerated] = useState<{ name: string; password: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminRow | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<AdminRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState("");

  const loadData = useCallback(async () => {
    const version = ++loadVersion.current;
    setIsLoading(true);
    setLoadError(false);
    try {
      const data = await getAdmins();
      if (version === loadVersion.current) setAdmins(data as AdminRow[]);
    } catch {
      if (version === loadVersion.current) setLoadError(true);
    } finally {
      if (version === loadVersion.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    return () => { loadVersion.current += 1; };
  }, [loadData]);

  async function handleCreate() {
    if (processingRef.current || !canOperate) return;
    if (!name.trim() || !email.trim()) {
      toast("氏名とメールを入力してください", "warning");
      return;
    }
    processingRef.current = true;
    setLoading(true);
    try {
      const result = await createAdmin({ email: email.trim(), name: name.trim() });
      if (!result.success) {
        toast(result.error, "warning");
        return;
      }
      setGenerated({ name: name.trim(), password: result.data.initialPassword });
      toast("管理者を作成しました", "success");
      setAddOpen(false);
      setName("");
      setEmail("");
      await loadData();
    } catch {
      setAddOpen(false);
      toast("管理者作成の結果を確認できませんでした。一覧を確認してください。", "warning");
      await loadData();
    } finally {
      processingRef.current = false;
      setLoading(false);
    }
  }

  async function handleResetPassword(admin: AdminRow) {
    if (processingRef.current || !canOperate) return;
    processingRef.current = true;
    setLoading(true);
    setGenerated(null);
    try {
      const result = await resetAdminPassword(admin.id);
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      setGenerated({ name: admin.name, password: result.data.newPassword });
      toast("パスワードをリセットしました", "success");
    } catch {
      toast("パスワード再発行の結果を確認できませんでした。変更されている可能性があります。", "danger");
    } finally {
      processingRef.current = false;
      setLoading(false);
    }
  }

  function openPasswordChange(admin: AdminRow) {
    setNewPassword("");
    setNewPasswordConfirmation("");
    setPasswordTarget(admin);
  }

  async function handleSetPassword() {
    if (!passwordTarget || processingRef.current || !canOperate) return;
    if (newPassword.length < 6) {
      toast("パスワードは6文字以上で入力してください", "warning");
      return;
    }
    if (newPassword !== newPasswordConfirmation) {
      toast("パスワードが一致しません", "warning");
      return;
    }
    processingRef.current = true;
    setLoading(true);
    try {
      const result = await setAdminPassword(passwordTarget.id, { newPassword, newPasswordConfirmation });
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(`${passwordTarget.name} のパスワードを変更しました`, "success");
      setPasswordTarget(null);
    } catch {
      toast("パスワード変更の結果を確認できませんでした。変更されている可能性があります。", "danger");
    } finally {
      setNewPassword("");
      setNewPasswordConfirmation("");
      processingRef.current = false;
      setLoading(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || processingRef.current || !canOperate) return;
    processingRef.current = true;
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
      setDeleteTarget(null);
      toast("管理者削除の結果を確認できませんでした。一覧を確認してください。", "warning");
      await loadData();
    } finally {
      processingRef.current = false;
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
        description="管理者の作成・パスワードの変更とリセット・削除"
        actions={<Button onClick={() => setAddOpen(true)} disabled={!canOperate}>＋ 管理者を追加</Button>}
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

      {loadError ? (
        <Alert tone="danger" title="管理者一覧を読み込めませんでした">
          <p className="mb-3">接続を確認して再試行してください。</p>
          <Button onClick={() => void loadData()} disabled={loading}>再試行</Button>
        </Alert>
      ) : isLoading ? (
        <div role="status" className="py-8 text-center text-[color:var(--ink-3)]">管理者一覧を読み込み中...</div>
      ) : (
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
                    disabled={!canOperate}
                  >
                    PW再発行
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="whitespace-nowrap"
                    onClick={() => openPasswordChange(a)}
                    disabled={!canOperate}
                  >
                    PW変更
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    className="whitespace-nowrap"
                    onClick={() => setDeleteTarget(a)}
                    disabled={!canOperate}
                  >
                    削除
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
      )}

      {/* 管理者追加モーダル */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="管理者を追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>キャンセル</Button>
            <Button onClick={handleCreate} disabled={!canOperate}>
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

      {/* パスワード変更モーダル */}
      <Modal
        open={!!passwordTarget}
        onClose={() => setPasswordTarget(null)}
        title="パスワードを変更"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPasswordTarget(null)}>キャンセル</Button>
            <Button onClick={handleSetPassword} disabled={!canOperate}>
              {loading ? "変更中..." : "変更する"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[13px] text-[color:var(--ink-3)]">
          {passwordTarget?.name}（{passwordTarget?.email}）のパスワードを変更します。
        </p>
        <FormRow>
          <FieldLabel required>新しいパスワード（6文字以上）</FieldLabel>
          <Input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </FormRow>
        <FormRow>
          <FieldLabel required>新しいパスワード（確認）</FieldLabel>
          <Input type="password" autoComplete="new-password" value={newPasswordConfirmation} onChange={(e) => setNewPasswordConfirmation(e.target.value)} />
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
            <Button variant="danger" onClick={handleDelete} disabled={!canOperate}>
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
