"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import type { PokerRoom } from "@/lib/mock-store/types";

export default function AdminRoomsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const firstCountryId = state.countries[0]?.id ?? "";
  const [selectedCountry, setSelectedCountry] = useState<string>(firstCountryId);
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<PokerRoom | null>(null);

  const rooms = state.rooms.filter((r) => r.countryId === selectedCountry);

  function addRoom() {
    if (!newName.trim()) {
      toast("ルーム名を入力してください", "warning");
      return;
    }
    const newRoom: PokerRoom = {
      id: `r-${nanoid(8)}`,
      countryId: selectedCountry,
      name: newName.trim(),
      address: newAddress.trim() || undefined,
      status: "active",
    };
    setState((prev) => ({ ...prev, rooms: [...prev.rooms, newRoom] }));
    toast("ルームを追加しました", "success");
    setAddOpen(false);
    setNewName("");
    setNewAddress("");
  }

  function archiveRoom(room: PokerRoom) {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === room.id ? { ...r, status: "archived" } : r
      ),
    }));
    toast(`${room.name} をアーカイブしました`, "info");
    setArchiveTarget(null);
  }

  function restoreRoom(room: PokerRoom) {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === room.id ? { ...r, status: "active" } : r
      ),
    }));
    toast(`${room.name} を復帰しました`, "success");
  }

  return (
    <PageContainer>
      <PageHeader
        title="国・ルーム管理"
        description="国タブを切り替えてポーカールームを管理します"
        actions={<Button onClick={() => setAddOpen(true)}>＋ ルームを追加</Button>}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap gap-2">
          {state.countries.map((c) => {
            const active = c.id === selectedCountry;
            const count = state.rooms.filter(
              (r) => r.countryId === c.id && r.status === "active"
            ).length;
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

      <SectionHeader
        title={state.countries.find((c) => c.id === selectedCountry)?.name ?? "-"}
      />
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
          {rooms.length === 0 && <EmptyRow colSpan={4}>登録されているルームがありません</EmptyRow>}
          {rooms.map((r) => (
            <TR key={r.id}>
              <TD className="font-bold text-[#E5E7EB]">{r.name}</TD>
              <TD className="text-[12px]">{r.address ?? "-"}</TD>
              <TD>
                {r.status === "active" ? (
                  <StatusTag tone="success">有効</StatusTag>
                ) : (
                  <StatusTag tone="neutral">アーカイブ</StatusTag>
                )}
              </TD>
              <TD className="text-right">
                {r.status === "active" ? (
                  <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(r)} title="アーカイブ">
                    <span className="text-[16px]">&#x1F5D1;&#xFE0E;</span>
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => restoreRoom(r)}>
                    復帰
                  </Button>
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={`ルームを追加（${state.countries.find((c) => c.id === selectedCountry)?.name ?? ""}）`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={addRoom}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>ルーム名</FieldLabel>
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="例: Metro Card Club"
          />
        </FormRow>
        <FormRow>
          <FieldLabel>住所</FieldLabel>
          <Input
            value={newAddress}
            onChange={(e) => setNewAddress(e.target.value)}
            placeholder="例: Makati, Manila"
          />
        </FormRow>
      </Modal>

      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && archiveRoom(archiveTarget)}
        title="ルームをアーカイブしますか？"
        description={`${archiveTarget?.name ?? ""} をアーカイブします。新規セッション等の選択肢から除外されます。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
