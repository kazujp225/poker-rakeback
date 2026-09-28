"use client";

import { useState, useEffect, useCallback } from "react";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input } from "@/components/ui/input";
import { ImagePicker } from "@/components/ui/image-picker";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { createRoom, updateRoom, getRooms, archiveRoom as archiveRoomAction, deleteRoom, getCountries, createCountry, archiveCountry } from "@/lib/actions/master";

type Country = Awaited<ReturnType<typeof getCountries>>[number];
type Room = Awaited<ReturnType<typeof getRooms>>[number];

export default function AdminRoomsPage() {
  const [countries, setCountries] = useState<Country[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [uploadingNewImage, setUploadingNewImage] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Room | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Room | null>(null);
  const [imageTarget, setImageTarget] = useState<Room | null>(null);
  const [editImageUrl, setEditImageUrl] = useState("");
  const [uploadingEditImage, setUploadingEditImage] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  
  const [addCountryOpen, setAddCountryOpen] = useState(false);
  const [newCountryName, setNewCountryName] = useState("");
  const [newCountryCode, setNewCountryCode] = useState("");
  const [newCountryCurrency, setNewCountryCurrency] = useState("");
  const [newCountryTimezone, setNewCountryTimezone] = useState("Asia/Tokyo");
  const [archiveCountryTarget, setArchiveCountryTarget] = useState<Country | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    try {
      const [cs, rs] = await Promise.all([getCountries(), getRooms()]);
      setCountries(cs);
      setRooms(rs);
      setSelectedCountry((current) =>
        current && cs.some((c) => c.id === current) ? current : (cs[0]?.id ?? "")
      );
    } catch {
      setLoadError("データの読み込みに失敗しました");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  async function handleAddCountry() {
    if (!newCountryName.trim()) { toast("国名を入力してください", "warning"); return; }
    if (newCountryCode.trim().length !== 2) { toast("国コードは2文字で入力してください", "warning"); return; }
    if (newCountryCurrency.trim().length !== 3) { toast("通貨コードは3文字で入力してください", "warning"); return; }
    if (!newCountryTimezone.trim()) { toast("タイムゾーンを入力してください", "warning"); return; }
    setLoading(true);
    try {
      const result = await createCountry({
        name: newCountryName.trim(),
        code: newCountryCode.trim().toUpperCase(),
        currencyCode: newCountryCurrency.trim().toUpperCase(),
        timezone: newCountryTimezone.trim(),
      });
      if (!result.success) { toast(result.error || "国の追加に失敗しました", "warning"); return; }
      toast("国を追加しました", "success");
      setAddCountryOpen(false);
      setNewCountryName("");
      setNewCountryCode("");
      setNewCountryCurrency("");
      setNewCountryTimezone("Asia/Tokyo");
      await loadAll();
    } catch {
      toast("国の追加に失敗しました", "danger");
    } finally {
      setLoading(false);
    }
  }

  async function handleArchiveCountry(country: Country) {
    try {
      const result = await archiveCountry(country.id);
      if (!result.success) { toast(result.error || "国のアーカイブに失敗しました", "warning"); return; }
      toast(`${country.name} をアーカイブしました`, "info");
      setArchiveCountryTarget(null);
      await loadAll();
    } catch {
      toast("国のアーカイブに失敗しました", "danger");
    }
  }

  async function handleAddRoom() {
    if (!newName.trim()) { toast("ルーム名を入力してください", "warning"); return; }
    setLoading(true);
    try {
      const result = await createRoom({ countryId: selectedCountry, name: newName.trim(), address: newAddress.trim() || undefined, imageUrl: newImageUrl || undefined });
      if (!result.success) { toast(result.error, "warning"); return; }
      toast("ルームを追加しました", "success");
      setAddOpen(false);
      setNewName(""); setNewAddress(""); setNewImageUrl("");
      await loadAll();
    } catch {
      toast("ルームの追加に失敗しました", "danger");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveImage() {
    if (!imageTarget) return;
    setSavingImage(true);
    try {
      const result = await updateRoom(imageTarget.id, { imageUrl: editImageUrl });
      if (!result.success) { toast(result.error, "warning"); return; }
      toast(`${imageTarget.name} の画像を更新しました`, "success");
      setImageTarget(null);
      setEditImageUrl("");
      await loadAll();
    } catch {
      toast("画像の保存に失敗しました", "danger");
    } finally {
      setSavingImage(false);
    }
  }

  async function handleArchive(room: Room) {
    try {
      const result = await archiveRoomAction(room.id);
      if (!result.success) { toast(result.error, "warning"); return; }
      toast(`${room.name} をアーカイブしました`, "info");
      setArchiveTarget(null);
      await loadAll();
    } catch {
      toast("ルームのアーカイブに失敗しました", "danger");
    }
  }

  async function handleDelete(room: Room) {
    try {
      const result = await deleteRoom(room.id);
      if (!result.success) { toast(result.error, "warning"); return; }
      toast(`${room.name} を削除しました`, "info");
      setDeleteTarget(null);
      await loadAll();
    } catch {
      toast("ルームの削除に失敗しました", "danger");
    }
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
            <Button variant="secondary" disabled={loadingData || !!loadError} onClick={() => setAddCountryOpen(true)}>＋ 国を追加</Button>
            <Button disabled={loadingData || !!loadError || !selectedCountry} onClick={() => setAddOpen(true)}>＋ ルームを追加</Button>
          </div>
        }
      />

      {loadingData ? (
        <p role="status" className="py-8 text-center text-[13px] text-[color:var(--ink-4)]">読み込み中...</p>
      ) : loadError ? (
        <div role="alert" className="flex flex-col gap-3 rounded-[3px] border border-[color:var(--danger-ink)] bg-[color:var(--tone-danger-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">{loadError}</p>
          <Button variant="secondary" className="min-h-11" onClick={() => void loadAll()}>再試行</Button>
        </div>
      ) : <>
      <Card className="mb-4">
        <div className="flex flex-wrap gap-2 items-center">
          {countries.map((c) => {
            const active = c.id === selectedCountry;
            const count = rooms.filter((r) => r.countryId === c.id).length;
            return (
              <div key={c.id} className={cn(
                "flex items-center gap-1 rounded-[2px] border p-1",
                active ? "bg-[color:var(--tone-info-bg)] border-[#3B72E8]" : "bg-transparent border-[color:var(--line)]"
              )}>
                <button
                  onClick={() => setSelectedCountry(c.id)}
                  className={cn(
                    "px-3 h-8 text-[13px] font-bold flex items-center gap-2",
                    active ? "text-[color:var(--info-ink)]" : "text-[color:var(--ink-1)] hover:text-[color:var(--info-ink)]"
                  )}
                >
                  <span>{c.name}</span>
                  <span className="text-[11px] text-[color:var(--ink-4)]">({count})</span>
                </button>
                <button
                  onClick={() => setArchiveCountryTarget(c)}
                  className="p-1 text-[color:var(--ink-4)] hover:text-[#dc1e32] transition-colors"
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
              <TD className="font-bold text-[color:var(--ink-1)]">{r.name}</TD>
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
                  <Button size="sm" variant="danger" onClick={() => setDeleteTarget(r)} title="削除">
                    削除
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </DataTable>
      </>}

      {/* ルーム追加モーダル */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        closeDisabled={loading || uploadingNewImage}
        title={`ルームを追加（${currentCountryName}）`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)} disabled={loading || uploadingNewImage}>キャンセル</Button>
            <Button onClick={handleAddRoom} disabled={loading || uploadingNewImage}>
              {uploadingNewImage ? "画像アップロード中..." : loading ? "追加中..." : "追加"}
            </Button>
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
        <ImagePicker
          label="店舗画像（カード・店舗ページに表示）"
          value={newImageUrl}
          height="h-40"
          disabled={loading}
          onUploaded={setNewImageUrl}
          onUploadingChange={setUploadingNewImage}
          onRemove={() => setNewImageUrl("")}
        />
      </Modal>

      {/* 店舗画像モーダル */}
      <Modal
        open={imageTarget !== null}
        onClose={() => setImageTarget(null)}
        closeDisabled={savingImage || uploadingEditImage}
        title={imageTarget ? `店舗画像を設定（${imageTarget.name}）` : "店舗画像"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setImageTarget(null)} disabled={savingImage || uploadingEditImage}>キャンセル</Button>
            <Button onClick={handleSaveImage} disabled={savingImage || uploadingEditImage}>
              {uploadingEditImage ? "画像アップロード中..." : savingImage ? "保存中..." : "保存"}
            </Button>
          </>
        }
      >
        <ImagePicker
          label="店舗画像（カード・店舗ページに表示）"
          value={editImageUrl}
          height="h-40"
          disabled={savingImage}
          onUploaded={setEditImageUrl}
          onUploadingChange={setUploadingEditImage}
          onRemove={() => setEditImageUrl("")}
        />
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

      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget)}
        title="ルームを削除しますか？"
        description={`${deleteTarget?.name ?? ""} を完全に削除します。元に戻せません。稼働や購入などの記録がある店舗は削除できないので、無効化してください。`}
        confirmLabel="削除"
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
