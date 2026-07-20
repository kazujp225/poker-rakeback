"use client";

import { useEffect } from "react";
import { Button } from "./button";

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidth = "max-w-md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} flex flex-col rounded-[3px] shadow-[0_8px_24px_rgba(0,0,0,0.5)]`}
        style={{ background: "#1a1d21", maxHeight: "90dvh" }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        {/* ヘッダー */}
        <div className="flex flex-shrink-0 items-start justify-between gap-4 px-4 pb-4 pt-5 sm:px-6">
          <h3 className="min-w-0 overflow-wrap-anywhere text-[18px] font-bold text-[#E5E7EB]">{title}</h3>
          <button
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-6 w-6 shrink-0 items-center justify-center text-[#6B7280] hover:text-[#E5E7EB]"
          >
            ×
          </button>
        </div>

        {/* スクロール可能な本文 */}
        <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-2 text-[14px] text-[#9CA3AF] sm:px-6">
          {children}
        </div>

        {/* フッター（常に画面内） */}
        {footer && (
          <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[#2A2E36] px-4 py-4 sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "実行",
  confirmVariant = "primary",
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            キャンセル
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p>{description}</p>
    </Modal>
  );
}
