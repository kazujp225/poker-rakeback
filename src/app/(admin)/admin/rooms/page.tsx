"use client";

import { useState, useEffect, useCallback } from "react";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { createRoom, getRooms, archiveRoom as archiveRoomAction, getCountries } from "@/lib/actions/master";

type Country = Awaited<ReturnType<typeof getCountries>>[number];
type Room = Awaited<ReturnType<typeof getRooms>>[number];

export default function AdminRoomsPage() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<Room | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAll = useCallback(async () => {
    const [cs, rs] = await Promise.all([getCountries(), getRooms()]);
    setCountries(cs);
    setRooms(rs);
    if (!selectedCountry && cs.length > 0) {
      setSelectedCountry(cs[0].id);
    }
  }, [selectedCountry]);

  useEffect(() => { loadAll(); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAddRoom() {
    if (!newName.trim()) { toast("ルーム名を入力してください", "warning"); return; }
    setLoading(true);
    const result = await createRoom({ countryId: selectedCountry, name: newName.trim(), address: newAddress.trim() || undefined });
    setLoading(false);
    if (!result.success) { toast(result.error, "warning"); return; }
    toast("ルームを追加しました", "success");
    setAddOpen(false);
    setNewName(""); setNewAddress("");
    await loadAll();
  }

  async function handleArchive(room: Room) {
    const result = await archiveRoomAction(room.id);
    if (!result.success) { toast(result.error, "warning"); return; }
    toast(`${room.name} をアーカイブしました`, "info");
    setArchiveTarget(null);
    await loadAll();
  }

  const currentCountryName = countries.find((c) => c.id === selectedCountry)?.name ?? "-";
  const filteredRooms = rooms.filter((r) => r.countryId === selectedCountry);

  return (
    <PageContainer>
      <PageHeader
        title="国・ルーム管理"
        description="国タブを切り替えてポーカールームを管理します"
        actions={<Button onClick={() => setAddOpen(true)}>＋ ルームを追加</Button>}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap gap-2">
          {countries.map((c) => {
            const active = c.id === selectedCountry;
            const count = rooms.filter((r) => r.countryId === c.id).length;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedCountry(c.id)}
                className={cn(
                  "px-4 h-10 rounded-[2px] border text-[14px] font-bold flex items-center gap-2",
                  active
                    ? "bg-[#1E2A4A] border-[#3B72E8] text-[#93B5FF]"
                    : "bg-transparent border-[#2A2E36] text-[#E5E7EB] hover:bg-[#22262E]"
                )}
              >
                <span>{c.name}</span>
                <span className="text-[11px] text-[#6B7280]">({count})</span>
              </button>
            );
          })}
        </div>
      </Card>

      <SectionHeader title={currentCountryName} />
      <DataTable>
        <THead>
          <TR>
            <TH>ルーム名</TH>
            <TH>住所</TH>
            <TH>ステータス</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {filteredRooms.length === 0 && <EmptyRow colSpan={4}>登録されているルームがありません</EmptyRow>}
          {filteredRooms.map((r) => (
            <TR key={r.id}>
              <TD className="font-bold text-[#E5E7EB]">{r.name}</TD>
              <TD className="text-[12px]">{r.address ?? "-"}</TD>
              <TD>
                <StatusTag tone="success">有効</StatusTag>
              </TD>
              <TD className="text-right">
                <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(r)} title="アーカイブ">
                  <span className="text-[16px]">&#x1F5D1;&#xFE0E;</span>
                </Button>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`ルームを追加（${currentCountryName}）`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>キャンセル</Button>
            <Button onClick={handleAddRoom} disabled={loading}>{loading ? "追加中..." : "追加"}</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>ルーム名</FieldLabel>
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="例: Metro Card Club" />
        </FormRow>
        <FormRow>
          <FieldLabel>住所</FieldLabel>
          <Input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="例: Makati, Manila" />
        </FormRow>
      </Modal>

      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && handleArchive(archiveTarget)}
        title="ルームをアーカイブしますか？"
        description={`${archiveTarget?.name ?? ""} をアーカイブします。新規セッション等の選択肢から除外されます。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
