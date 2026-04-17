"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJst, getRoomById } from "@/lib/mock-store/selectors";
import type { ShopStaff } from "@/lib/mock-store/types";

function generatePassword(): string {
  return nanoid(10);
}

export default function AdminShopStaffsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const activeRooms = state.rooms.filter((r) => r.status === "active");
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roomId, setRoomId] = useState<string>(activeRooms[0]?.id ?? "");
  const [generated, setGenerated] = useState<{
    staff: ShopStaff;
    password: string;
  } | null>(null);

  function addStaff() {
    if (!name.trim() || !email.trim() || !roomId) {
      toast("氏名・メール・所属ルームを入力してください", "warning");
      return;
    }
    const password = generatePassword();
    const newStaff: ShopStaff = {
      id: `s-${nanoid(8)}`,
      email: email.trim(),
      name: name.trim(),
      roomId,
      mustChangePassword: true,
      status: "active",
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, shopStaffs: [...prev.shopStaffs, newStaff] }));
    setGenerated({ staff: newStaff, password });
    toast("店舗スタッフを作成しました", "success");
    setAddOpen(false);
    setName("");
    setEmail("");
  }

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader
        title="店舗スタッフ管理"
        description="店舗スタッフの作成と一覧。1スタッフにつき1店舗のみ所属できます"
        actions={<Button onClick={() => setAddOpen(true)}>＋ スタッフを作成</Button>}
      />

      {generated && (
        <div className="mb-4">
          <Alert tone="success" title={`初期パスワードを発行しました: ${generated.staff.name}`}>
            <div className="text-[14px] text-[#323232] mt-1">
              初期パスワード:
              <span className="font-mono font-bold ml-2 px-2 py-0.5 bg-white rounded border border-[#d6d6d6]">
                {generated.password}
              </span>
            </div>
            <p className="text-[12px] text-[#595959] mt-2">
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
          {state.shopStaffs.length === 0 && <EmptyRow colSpan={6} />}
          {state.shopStaffs.map((s) => {
            const room = getRoomById(state, s.roomId);
            return (
              <TR key={s.id}>
                <TD className="font-bold text-[#323232]">{s.name}</TD>
                <TD className="text-[12px]">{s.email}</TD>
                <TD>{room?.name ?? "-"}</TD>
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
                <TD className="text-[12px]">{formatJst(s.createdAt)}</TD>
              </TR>
            );
          })}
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
            <Button onClick={addStaff}>作成（PW発行）</Button>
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
            {activeRooms.length === 0 && <option value="">登録済みルームがありません</option>}
            {activeRooms.map((r) => (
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
