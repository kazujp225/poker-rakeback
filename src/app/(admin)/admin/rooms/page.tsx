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
import { createRoom, updateRoom, getRooms, archiveRoom as archiveRoomAction, getCountries, createCountry, archiveCountry } from "@/lib/actions/master";

type Country = Awaited<ReturnType<typeof getCountries>>[number];
type Room = Awaited<ReturnType<typeof getRooms>>[number];

// 汎用の画像アップロード（コンテンツと同じエンドポイントを再利用）
async function uploadImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);
  const res = await fetch("/api/content/upload", { method: "POST", body: formData });
  const data = (await res.json().catch(() => ({}))) as { imageUrl?: string; error?: string };
  if (!res.ok || !data.imageUrl) throw new Error(data.error ?? "画像のアップロードに失敗しました");
  return data.imageUrl;
}

function RoomImageField({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(file?: File | null) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast("画像ファイルは10MB以下にしてください", "warning");
      return;
    }
    setBusy(true);
    try {
      onChange(await uploadImage(file));
      toast("画像をアップロードしました", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "画像のアップロードに失敗しました", "warning");
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormRow>
      <FieldLabel>店舗画像（カード・店舗ページに表示）</FieldLabel>
      <label className="block cursor-pointer overflow-hidden rounded-[3px] border-2 border-dashed border-[#374151] transition-colors hover:border-[#6B7280]">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            pick(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
        {value ? (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value} alt="店舗画像" className="h-40 w-full object-cover" />
            <div className="bg-[#16191F] px-4 py-2.5 text-[12px] font-bold text-[#93B5FF]">
              {busy ? "アップロード中..." : "画像を差し替える →"}
            </div>
          </div>
        ) : (
          <div className="px-4 py-8 text-center">
            <div className="text-3xl text-[#6B7280]">＋</div>
            <div className="mt-2 text-[13px] font-bold text-[#E5E7EB]">
              {busy ? "アップロード中..." : "画像をドロップまたは選択"}
            </div>
            <div className="mt-1 text-[11px] text-[#6B7280]">JPEG・PNG・WebP / 最大10MB</div>
          </div>
        )}
      </label>
      {value && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[12px] font-bold text-[#F87171] hover:underline"
          >
            画像を削除
          </button>
        </div>
      )}
    </FormRow>
  );
}

export default function AdminRoomsPage() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<Room | null>(null);
  const [imageTarget, setImageTarget] = useState<Room | null>(null);
  const [editImageUrl, setEditImageUrl] = useState("");
  const [savingImage, setSavingImage] = useState(false);
  
  const [addCountryOpen, setAddCountryOpen] = useState(false);
  const [newCountryName, setNewCountryName] = useState("");
  const [newCountryCode, setNewCountryCode] = useState("");
  const [newCountryCurrency, setNewCountryCurrency] = useState("");
  const [newCountryTimezone, setNewCountryTimezone] = useState("Asia/Tokyo");
  const [archiveCountryTarget, setArchiveCountryTarget] = useState<Country | null>(null);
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

  async function handleAddCountry() {
    if (!newCountryName.trim()) { toast("国名を入力してください", "warning"); return; }
    if (newCountryCode.trim().length !== 2) { toast("国コードは2文字で入力してください", "warning"); return; }
    if (newCountryCurrency.trim().length !== 3) { toast("通貨コードは3文字で入力してください", "warning"); return; }
    if (!newCountryTimezone.trim()) { toast("タイムゾーンを入力してください", "warning"); return; }
    setLoading(true);
    const result = await createCountry({
      name: newCountryName.trim(),
      code: newCountryCode.trim().toUpperCase(),
      currencyCode: newCountryCurrency.trim().toUpperCase(),
      timezone: newCountryTimezone.trim(),
    });
    setLoading(false);
    if (!result.success) { toast(result.error || "国の追加に失敗しました", "warning"); return; }
    toast("国を追加しました", "success");
    setAddCountryOpen(false);
    setNewCountryName("");
    setNewCountryCode("");
    setNewCountryCurrency("");
    setNewCountryTimezone("Asia/Tokyo");
    await loadAll();
  }

  async function handleArchiveCountry(country: Country) {
    const result = await archiveCountry(country.id);
    if (!result.success) { toast(result.error || "国のアーカイブに失敗しました", "warning"); return; }
    toast(`${country.name} をアーカイブしました`, "info");
    setArchiveCountryTarget(null);
    setSelectedCountry("");
    await loadAll();
  }

  async function handleAddRoom() {
    if (!newName.trim()) { toast("ルーム名を入力してください", "warning"); return; }
    setLoading(true);
    const result = await createRoom({ countryId: selectedCountry, name: newName.trim(), address: newAddress.trim() || undefined, imageUrl: newImageUrl || undefined });
    setLoading(false);
    if (!result.success) { toast(result.error, "warning"); return; }
    toast("ルームを追加しました", "success");
    setAddOpen(false);
    setNewName(""); setNewAddress(""); setNewImageUrl("");
    await loadAll();
  }

  async function handleSaveImage() {
    if (!imageTarget) return;
    setSavingImage(true);
    const result = await updateRoom(imageTarget.id, { imageUrl: editImageUrl });
    setSavingImage(false);
    if (!result.success) { toast(result.error, "warning"); return; }
    toast(`${imageTarget.name} の画像を更新しました`, "success");
    setImageTarget(null);
    setEditImageUrl("");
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
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setAddCountryOpen(true)}>＋ 国を追加</Button>
            <Button onClick={() => setAddOpen(true)}>＋ ルームを追加</Button>
          </div>
        }
      />

      <Card className="mb-4">
        <div className="flex flex-wrap gap-2 items-center">
          {countries.map((c) => {
            const active = c.id === selectedCountry;
            const count = rooms.filter((r) => r.countryId === c.id).length;
            return (
              <div key={c.id} className={cn(
                "flex items-center gap-1 rounded-[2px] border p-1",
                active ? "bg-[#1E2A4A] border-[#3B72E8]" : "bg-transparent border-[#2A2E36]"
              )}>
                <button
                  onClick={() => setSelectedCountry(c.id)}
                  className={cn(
                    "px-3 h-8 text-[13px] font-bold flex items-center gap-2",
                    active ? "text-[#93B5FF]" : "text-[#E5E7EB] hover:text-[#93B5FF]"
                  )}
                >
                  <span>{c.name}</span>
                  <span className="text-[11px] text-[#6B7280]">({count})</span>
                </button>
                <button
                  onClick={() => setArchiveCountryTarget(c)}
                  className="p-1 text-[#6B7280] hover:text-[#dc1e32] transition-colors"
                  title="国をアーカイブ"
                >
                  <span className="text-[14px]">&#x1F5D1;&#xFE0E;</span>
                </button>
              </div>
            );
          })}
        </div>
      </Card>

      <SectionHeader title={currentCountryName} />
      <DataTable paginated stickyActions>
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
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setImageTarget(r);
                      setEditImageUrl((r as { imageUrl?: string | null }).imageUrl ?? "");
                    }}
                    title="店舗画像を設定"
                  >
                    画像
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setArchiveTarget(r)} title="無効化">
                    無効化
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>

      {/* ルーム追加モーダル */}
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
        <RoomImageField value={newImageUrl} onChange={setNewImageUrl} />
      </Modal>

      {/* 店舗画像モーダル */}
      <Modal
        open={imageTarget !== null}
        onClose={() => setImageTarget(null)}
        title={imageTarget ? `店舗画像を設定（${imageTarget.name}）` : "店舗画像"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setImageTarget(null)}>キャンセル</Button>
            <Button onClick={handleSaveImage} disabled={savingImage}>{savingImage ? "保存中..." : "保存"}</Button>
          </>
        }
      >
        <RoomImageField value={editImageUrl} onChange={setEditImageUrl} />
      </Modal>

      {/* 国追加モーダル */}
      <Modal
        open={addCountryOpen}
        onClose={() => setAddCountryOpen(false)}
        title="国を追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddCountryOpen(false)}>キャンセル</Button>
            <Button onClick={handleAddCountry} disabled={loading}>{loading ? "追加中..." : "追加"}</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>国名</FieldLabel>
          <Input value={newCountryName} onChange={(e) => setNewCountryName(e.target.value)} placeholder="例: フィリピン" />
        </FormRow>
        <FormRow>
          <FieldLabel required>国コード (2文字)</FieldLabel>
          <Input value={newCountryCode} onChange={(e) => setNewCountryCode(e.target.value)} placeholder="例: PH, JP, KR" maxLength={2} />
        </FormRow>
        <FormRow>
          <FieldLabel required>通貨コード (3文字)</FieldLabel>
          <Input value={newCountryCurrency} onChange={(e) => setNewCountryCurrency(e.target.value)} placeholder="例: PHP, JPY, KRW" maxLength={3} />
        </FormRow>
        <FormRow>
          <FieldLabel required>タイムゾーン</FieldLabel>
          <Input value={newCountryTimezone} onChange={(e) => setNewCountryTimezone(e.target.value)} placeholder="例: Asia/Manila, Asia/Tokyo" />
        </FormRow>
      </Modal>

      {/* ルームアーカイブ確認 */}
      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && handleArchive(archiveTarget)}
        title="ルームをアーカイブしますか？"
        description={`${archiveTarget?.name ?? ""} をアーカイブします。新規セッション等の選択肢から除外されます。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />

      {/* 国アーカイブ確認 */}
      <ConfirmModal
        open={archiveCountryTarget !== null}
        onClose={() => setArchiveCountryTarget(null)}
        onConfirm={() => archiveCountryTarget && handleArchiveCountry(archiveCountryTarget)}
        title="国をアーカイブしますか？"
        description={`${archiveCountryTarget?.name ?? ""} をアーカイブします。紐づくルーム（店舗）も選択肢から除外されます。`}
        confirmLabel="アーカイブ"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
