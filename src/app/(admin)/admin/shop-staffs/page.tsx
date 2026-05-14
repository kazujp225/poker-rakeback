"use client";

import { useState, useEffect, useCallback } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { createShopStaff, getShopStaffs } from "@/lib/actions/staff";
import { getRooms } from "@/lib/actions/master";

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
  const [staffs, setStaffs] = useState<StaffRow[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roomId, setRoomId] = useState("");
  const [loading, setLoading] = useState(false);
  const [generated, setGenerated] = useState<{
    name: string;
    password: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    const [staffData, roomData] = await Promise.all([
      getShopStaffs(),
      getRooms(),
    ]);
    setStaffs(staffData as StaffRow[]);
    setRooms(roomData.map((r) => ({ id: r.id, name: r.name })));
    if (!roomId && roomData.length > 0) {
      setRoomId(roomData[0].id);
    }
  }, [roomId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreate() {
    if (!name.trim() || !email.trim() || !roomId) {
      toast("氏名・メール・所属ルームを入力してください", "warning");
      return;
    }
    setLoading(true);
    try {
      const result = await createShopStaff({
        email: email.trim(),
        name: name.trim(),
        roomId,
      });

      if (!result.success) {
        toast(result.error, "warning");
        setLoading(false);
        return;
      }

      setGenerated({ name: name.trim(), password: result.data.initialPassword });
      toast("店舗スタッフを作成しました", "success");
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

  function formatDate(d: Date | string) {
    const date = typeof d === "string" ? new Date(d) : d;
    return date.toLocaleDateString("ja-JP");
  }

  return (
    <PageContainer>
      <PageHeader
        title="店舗スタッフ管理"
        description="店舗スタッフの作成と一覧。1スタッフにつき1店舗のみ所属できます"
        actions={<Button onClick={() => setAddOpen(true)}>＋ スタッフを作成</Button>}
      />

      {generated && (
        <div className="mb-4">
          <Alert tone="success" title={`初期パスワードを発行しました: ${generated.name}`}>
            <div className="text-[14px] text-[#E5E7EB] mt-1">
              初期パスワード:
              <span className="font-mono font-bold ml-2 px-2 py-0.5 bg-transparent rounded border border-[#374151]">
                {generated.password}
              </span>
            </div>
            <p className="text-[12px] text-[#9CA3AF] mt-2">
              この画面を閉じると再表示できません。スタッフ本人に安全に共有してください。
            </p>
            <div className="mt-2">
              <Button size="sm" variant="secondary" onClick={() => setGenerated(null)}>
                閉じる
              </Button>
            </div>
          </Alert>
        </div>
      )}

      <DataTable>
        <THead>
          <TR>
            <TH>氏名</TH>
            <TH>メール</TH>
            <TH>所属ルーム</TH>
            <TH>初回PW</TH>
            <TH>ステータス</TH>
            <TH>登録日</TH>
          </TR>
        </THead>
        <TBody>
          {staffs.length === 0 && <EmptyRow colSpan={6} />}
          {staffs.map((s) => (
            <TR key={s.id}>
              <TD className="font-bold text-[#E5E7EB]">{s.name}</TD>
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
            </TR>
          ))}
        </TBody>
      </DataTable>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="店舗スタッフを作成"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={handleCreate} disabled={loading}>
              {loading ? "作成中..." : "作成（PW発行）"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>氏名</FieldLabel>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例: 山田 太郎" />
        </FormRow>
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
        </FormRow>
      </Modal>
    </PageContainer>
  );
}
