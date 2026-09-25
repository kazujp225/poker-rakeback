"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  createShopStaff,
  deleteStaff,
  getShopStaffs,
  reactivateStaff,
  resetStaffPassword,
  suspendStaff,
} from "@/lib/actions/staff";
import { getRooms } from "@/lib/actions/master";
import {
  createShopStaffDataLoader,
  runShopStaffCreation,
  selectShopStaffRoomId,
} from "@/lib/admin/shop-staffs-data";

type StaffRow = {
  id: string;
  email: string;
  name: string;
  roomId: string;
  mustChangePassword: boolean;
  status: string;
  createdAt: Date;
  room: { id: string; name: string } | null;
};

type RoomOption = {
  id: string;
  name: string;
};

export default function AdminShopStaffsPage() {
  const [loader] = useState(() =>
    createShopStaffDataLoader<StaffRow, RoomOption>({
      getStaffs: async () => (await getShopStaffs()) as StaffRow[],
      getRooms: async () =>
        (await getRooms()).map((room) => ({ id: room.id, name: room.name })),
    }),
  );
  const [loadState, setLoadState] = useState(loader.getSnapshot);
  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [roomId, setRoomId] = useState("");
  const [creating, setCreating] = useState(false);
  const mountedRef = useRef(false);
  const creatingRef = useRef(false);
  const [generated, setGenerated] = useState<{
    email: string;
    password: string;
    roomName: string;
  } | null>(null);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffRow | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = loader.subscribe((next) => {
      setLoadState(next);
      if (next.status === "ready") {
        setRoomId((current) => selectShopStaffRoomId(current, next.rooms));
      }
    });
    void loader.load().catch(() => undefined);
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [loader]);

  const retryLoad = useCallback(() => {
    void loader.load().catch(() => undefined);
  }, [loader]);

  async function handleCreate() {
    if (!email.trim() || !roomId) {
      toast("メールと所属ルームを入力してください", "warning");
      return;
    }
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      const submittedEmail = email.trim();
      const selectedRoom = loadState.rooms.find((room) => room.id === roomId);
      const result = await runShopStaffCreation({
        create: () => createShopStaff({ email: submittedEmail, roomId }),
        refresh: () => loader.load(true),
      });
      if (!mountedRef.current) return;
      if (!result.created) {
        toast(result.error, "warning");
        return;
      }

      setGenerated({
        email: submittedEmail,
        password: result.data.initialPassword,
        roomName: selectedRoom?.name ?? "",
      });
      toast("店舗アカウントを作成しました", "success");
      setAddOpen(false);
      setEmail("");
      if (result.refreshFailed) {
        toast("作成後の一覧更新に失敗しました。再試行してください", "warning");
      }
    } finally {
      creatingRef.current = false;
      if (mountedRef.current) setCreating(false);
    }
  }

  async function handleResetPassword(staff: StaffRow) {
    setBusyStaffId(staff.id);
    try {
      const result = await resetStaffPassword(staff.id);
      if (!mountedRef.current) return;
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      setResetTarget(null);
      setGenerated({
        email: staff.email,
        password: result.data.newPassword,
        roomName: staff.room?.name ?? "",
      });
      toast("パスワードを再発行しました", "success");
      await loader.load(true).catch(() => undefined);
    } finally {
      if (mountedRef.current) setBusyStaffId(null);
    }
  }

  async function handleToggleStatus(staff: StaffRow) {
    setBusyStaffId(staff.id);
    try {
      const result =
        staff.status === "active"
          ? await suspendStaff(staff.id)
          : await reactivateStaff(staff.id);
      if (!mountedRef.current) return;
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast(staff.status === "active" ? "アカウントを停止しました" : "アカウントを再開しました", "success");
      await loader.load(true).catch(() => undefined);
    } finally {
      if (mountedRef.current) setBusyStaffId(null);
    }
  }

  async function handleDelete(staff: StaffRow) {
    setBusyStaffId(staff.id);
    try {
      const result = await deleteStaff(staff.id);
      if (!mountedRef.current) return;
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      setDeleteTarget(null);
      toast("アカウントを削除しました", "success");
      await loader.load(true).catch(() => undefined);
    } finally {
      if (mountedRef.current) setBusyStaffId(null);
    }
  }

  const { staffs, rooms } = loadState;

  function formatDate(d: Date | string) {
    const date = typeof d === "string" ? new Date(d) : d;
    return date.toLocaleDateString("ja-JP");
  }

  return (
    <PageContainer>
      <PageHeader
        title="店舗アカウント管理"
        description="店舗アカウントの作成と一覧。1アカウントにつき1店舗を割り当てます"
        actions={<Button onClick={() => setAddOpen(true)}>＋ アカウントを作成</Button>}
      />

      {generated && (
        <div className="mb-4">
          <Alert tone="success" title={`初期パスワードを発行しました: ${generated.roomName}`}>
            <div className="text-[14px] text-[color:var(--ink-1)] mt-1">
              メール: <span className="font-mono font-bold">{generated.email}</span>
            </div>
            <div className="text-[14px] text-[color:var(--ink-1)] mt-1 flex items-center gap-2 flex-wrap">
              初期パスワード:
              <span className="font-mono font-bold ml-2 px-2 py-0.5 bg-transparent rounded border border-[color:var(--surface-5)]">
                {generated.password}
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(generated.password);
                  toast("パスワードをコピーしました", "success");
                }}
              >
                コピー
              </Button>
            </div>
            <p className="text-[12px] text-[color:var(--ink-3)] mt-2">
              この画面を閉じると再表示できません。紛失した場合は一覧の「リセット」ボタンでパスワードを再発行できます。
            </p>
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={() => setGenerated(null)}>
                閉じる
              </Button>
            </div>
          </Alert>
        </div>
      )}

      {loadState.status === "error" && (
        <Alert tone="danger" title="一覧を更新できませんでした" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadState.error}</span>
            <Button size="sm" variant="secondary" onClick={retryLoad}>
              再試行
            </Button>
          </div>
        </Alert>
      )}
      {loadState.status === "loading" && staffs.length > 0 && (
        <Alert tone="info" className="mb-4">
          一覧を更新しています...
        </Alert>
      )}

      <DataTable paginated>
        <THead>
          <TR>
            <TH>アカウント名</TH>
            <TH>メール</TH>
            <TH>所属ルーム</TH>
            <TH>初回PW</TH>
            <TH>ステータス</TH>
            <TH>登録日</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {loadState.status === "loading" && staffs.length === 0 && (
            <EmptyRow colSpan={7}>読み込み中...</EmptyRow>
          )}
          {loadState.status === "ready" && staffs.length === 0 && (
            <EmptyRow colSpan={7} />
          )}
          {staffs.map((s) => (
            <TR key={s.id}>
              <TD className="font-bold text-[color:var(--ink-1)]">{s.name}</TD>
              <TD className="text-[12px]">{s.email}</TD>
              <TD>{s.room?.name ?? "-"}</TD>
              <TD>
                {s.mustChangePassword ? (
                  <StatusTag tone="warning">未変更</StatusTag>
                ) : (
                  <StatusTag tone="success">変更済</StatusTag>
                )}
              </TD>
              <TD>
                {s.status === "active" ? (
                  <StatusTag tone="success">有効</StatusTag>
                ) : (
                  <StatusTag tone="neutral">停止中</StatusTag>
                )}
              </TD>
              <TD className="text-[12px]">{formatDate(s.createdAt)}</TD>
              <TD className="text-right">
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyStaffId === s.id}
                    onClick={() => setResetTarget(s)}
                  >
                    リセット
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyStaffId === s.id}
                    onClick={() => void handleToggleStatus(s)}
                  >
                    {s.status === "active" ? "停止" : "再開"}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busyStaffId === s.id}
                    onClick={() => setDeleteTarget(s)}
                  >
                    削除
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="アカウントを削除しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              キャンセル
            </Button>
            <Button
              variant="danger"
              disabled={busyStaffId !== null}
              onClick={() => deleteTarget && void handleDelete(deleteTarget)}
            >
              {busyStaffId ? "削除中..." : "削除する"}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[color:var(--ink-2)]">
          {deleteTarget?.name}（{deleteTarget?.email}）を削除します。この操作は取り消せません。
        </p>
      </Modal>

      <Modal
        open={resetTarget !== null}
        onClose={() => setResetTarget(null)}
        title="パスワードを再発行しますか？"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetTarget(null)}>
              キャンセル
            </Button>
            <Button
              variant="danger"
              disabled={busyStaffId !== null}
              onClick={() => resetTarget && void handleResetPassword(resetTarget)}
            >
              {busyStaffId ? "再発行中..." : "再発行する"}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[color:var(--ink-2)]">
          {resetTarget?.name}（{resetTarget?.email}）の現在のパスワードは無効になります。
          新しいパスワードはこの直後に一度だけ表示されます。
        </p>
      </Modal>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="店舗アカウントを作成"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={handleCreate} disabled={creating}>
              {creating ? "作成中..." : "作成（PW発行）"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>メール</FieldLabel>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="staff@example.com"
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>所属ルーム</FieldLabel>
          <Select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            {rooms.length === 0 && <option value="">登録済みルームがありません</option>}
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
          <p className="text-[11px] text-[color:var(--ink-3)] mt-1">
            アカウント名はルーム名から自動生成されます
          </p>
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
