"use client";

import { useEffect, useState, type DragEvent } from "react";
import { FieldLabel, FormRow } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";

// 画像入力の共通コンポーネント。
// 管理画面のどこでも「クリックで選択 / ドラッグ&ドロップ」で画像を登録できるようにする。
//
// 2つのモードがある:
//  - onUploaded を渡す … 選んだ時点でアップロードし、URLを親へ返す（即時モード）
//  - onFileSelect を渡す … アップロードは親が保存時に行う（遅延モード）
//    キャンセルされた場合に不要な画像を残さないため、コンテンツ管理はこちらを使う。

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function imageValidationError(file: File) {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    return "JPEG・PNG・WebP形式の画像を選択してください";
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return "画像ファイルは10MB以下にしてください";
  }
  return null;
}

export async function uploadImageFile(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);

  const response = await fetch("/api/content/upload", {
    method: "POST",
    body: formData,
  });
  const data = (await response.json().catch(() => ({}))) as {
    imageUrl?: string;
    error?: string;
  };
  if (!response.ok || !data.imageUrl) {
    throw new Error(data.error ?? "画像のアップロードに失敗しました");
  }
  return data.imageUrl;
}

export function ImagePicker({
  label = "画像ファイル",
  hint,
  value,
  file = null,
  disabled = false,
  height = "h-48",
  onFileSelect,
  onUploaded,
  onUploadingChange,
  onRemove,
}: {
  label?: string;
  hint?: string;
  /** 保存済みの画像URL */
  value: string;
  /** 遅延モードで選択中のファイル（プレビュー用） */
  file?: File | null;
  disabled?: boolean;
  height?: string;
  /** 遅延モード: 選んだファイルを親に渡す（アップロードは親が行う） */
  onFileSelect?: (file: File) => void;
  /** 即時モード: アップロード後のURLを親に渡す */
  onUploaded?: (url: string) => void;
  /** 即時モードの通信中状態を親へ通知する */
  onUploadingChange?: (uploading: boolean) => void;
  onRemove: () => void;
}) {
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    const previewFile = file ?? selectedFile;
    if (!previewFile) {
      setLocalPreview(null);
      return;
    }
    const objectUrl = URL.createObjectURL(previewFile);
    setLocalPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file, selectedFile]);

  const busy = disabled || uploading;

  async function selectFile(picked: File | undefined) {
    if (!picked || busy) return;
    setUploadError(null);
    const error = imageValidationError(picked);
    if (error) {
      setUploadError(error);
      toast(error, "warning");
      return;
    }
    if (onFileSelect) {
      onFileSelect(picked);
      return;
    }
    setSelectedFile(picked);
    setUploading(true);
    onUploadingChange?.(true);
    try {
      onUploaded?.(await uploadImageFile(picked));
      toast("画像をアップロードしました", "success");
    } catch (e) {
      const message = e instanceof Error ? e.message : "画像のアップロードに失敗しました";
      setSelectedFile(null);
      setUploadError(message);
      toast(message, "warning");
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragActive(false);
    if (busy) return;
    selectFile(event.dataTransfer.files[0]);
  }

  const previewUrl = localPreview ?? value;

  return (
    <FormRow>
      <FieldLabel>{label}</FieldLabel>
      <label
        onDragEnter={(event) => {
          event.preventDefault();
          if (!busy) setDragActive(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragActive(false);
        }}
        onDrop={handleDrop}
        className={`block cursor-pointer overflow-hidden rounded-[3px] border-2 border-dashed transition-colors ${
          dragActive
            ? "border-[color:var(--accent)] bg-[color:color-mix(in_srgb,var(--accent)_7%,transparent)]"
            : "border-[color:var(--surface-5)] hover:border-[color:var(--ink-4)]"
        } ${busy ? "pointer-events-none opacity-50" : ""}`}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="sr-only"
          onChange={(event) => {
            selectFile(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
        />
        {previewUrl ? (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl} alt={label} className={`${height} w-full object-cover`} />
            <div className="flex items-center justify-between gap-3 bg-[color:var(--surface-4)] px-4 py-3">
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-[color:var(--ink-1)]">
                  {uploading ? "アップロード中..." : "画像を差し替える"}
                </div>
                <div className="truncate text-[11px] text-[color:var(--ink-4)]">
                  {file
                    ? `${file.name} / ${(file.size / 1024 / 1024).toFixed(1)}MB`
                    : "保存済みの画像"}
                </div>
              </div>
              <span className="whitespace-nowrap text-[11px] font-bold text-[color:var(--info-ink)]">
                選択 →
              </span>
            </div>
          </div>
        ) : (
          <div className="px-4 py-8 text-center">
            <div className="text-3xl text-[color:var(--ink-4)]">＋</div>
            <div className="mt-2 text-[14px] font-bold text-[color:var(--ink-1)]">
              {uploading ? "アップロード中..." : "画像をドロップまたはクリックして選択"}
            </div>
            <div className="mt-1 text-[11px] text-[color:var(--ink-4)]">
              {hint ?? "JPEG・PNG・WebP / 最大10MB"}
            </div>
          </div>
        )}
      </label>
      {previewUrl && (
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setSelectedFile(null);
              setUploadError(null);
              onRemove();
            }}
            className="text-[12px] font-bold text-[color:var(--danger-ink)] hover:underline disabled:opacity-40"
          >
            画像を削除
          </button>
        </div>
      )}
      {uploadError && (
        <p role="alert" className="mt-2 text-[12px] font-bold text-[color:var(--danger-ink)]">
          {uploadError}
        </p>
      )}
    </FormRow>
  );
}
