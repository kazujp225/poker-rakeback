"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./button";
import { setDialogToastViewport } from "./dialog-toast-viewport";

const openDialogStack: HTMLElement[] = [];

export type BodyScrollLockController = {
  acquire: (body: HTMLElement) => () => void;
};

export function createBodyScrollLockController(): BodyScrollLockController {
  const states = new Map<HTMLElement, { count: number; previousOverflow: string }>();

  return {
    acquire: (body) => {
      const state = states.get(body) ?? {
        count: 0,
        previousOverflow: body.style.overflow,
      };
      state.count += 1;
      states.set(body, state);
      body.style.overflow = "hidden";

      let released = false;
      return () => {
        if (released) return;
        released = true;
        state.count -= 1;
        if (state.count > 0) return;
        body.style.overflow = state.previousOverflow;
        states.delete(body);
      };
    },
  };
}

const bodyScrollLocks = createBodyScrollLockController();

function isTopDialog(dialog: HTMLElement) {
  return openDialogStack[openDialogStack.length - 1] === dialog;
}

export function focusDialogInitial(container: HTMLElement): HTMLElement {
  const focusable = Array.from(
    container.querySelectorAll<HTMLElement>(
      '[autofocus], button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).find((element) => element.getClientRects().length > 0 && element.getAttribute("aria-hidden") !== "true");
  const target = focusable ?? container;
  target.focus();
  return target;
}

export function trapDialogTab(
  container: HTMLElement,
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">,
): boolean {
  if (event.key !== "Tab") return false;
  const focusable = Array.from(
    container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element.getClientRects().length > 0 && element.getAttribute("aria-hidden") !== "true");

  if (focusable.length === 0) {
    event.preventDefault();
    container.focus();
    return true;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = container.ownerDocument.activeElement;
  if (event.shiftKey && (active === first || !container.contains(active))) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && (active === last || !container.contains(active))) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

export function isDialogDismissKey(key: string, closeAllowed: boolean) {
  return key === "Escape" && closeAllowed;
}

export function restoreDialogFocus(trigger: HTMLElement | null): boolean {
  if (!trigger?.isConnected) return false;
  trigger.focus();
  return true;
}

export type ConfirmActionController = {
  isPending: () => boolean;
  run: (blocked: boolean, action: () => unknown) => Promise<boolean>;
  setMounted: (mounted: boolean) => void;
};

export function createConfirmActionController(
  onPendingChange: (pending: boolean) => void,
): ConfirmActionController {
  let pending = false;
  let mounted = true;

  return {
    isPending: () => pending,
    setMounted: (nextMounted) => {
      mounted = nextMounted;
    },
    run: async (blocked, action) => {
      if (blocked || pending) return false;
      pending = true;
      try {
        if (mounted) onPendingChange(true);
        await action();
        return true;
      } finally {
        pending = false;
        if (mounted) onPendingChange(false);
      }
    },
  };
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  maxWidth = "max-w-md",
  closeDisabled = false,
  dismissOnBackdrop = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  closeDisabled?: boolean;
  // 背景（画面外）クリックで閉じるか。
  // 既定は false。入力途中に画面外を誤タップして内容が消える事故を防ぐため、
  // 閉じる操作は ×・キャンセル・Esc に限定する。
  // 入力を持たない閲覧専用のモーダルだけ true を明示する。
  dismissOnBackdrop?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousDialog = openDialogStack[openDialogStack.length - 1];
    openDialogStack.push(dialog);
    setDialogToastViewport(dialog.querySelector("[data-dialog-toast-viewport]"));
    focusDialogInitial(dialog);
    if (previousDialog) {
      previousDialog.setAttribute("aria-hidden", "true");
      previousDialog.inert = true;
    }
    return () => {
      const wasTopDialog = isTopDialog(dialog);
      const dialogIndex = openDialogStack.indexOf(dialog);
      if (dialogIndex >= 0) openDialogStack.splice(dialogIndex, 1);
      setDialogToastViewport(openDialogStack.at(-1)?.querySelector("[data-dialog-toast-viewport]") ?? null);
      if (wasTopDialog) {
        const revealedDialog = openDialogStack[openDialogStack.length - 1];
        if (revealedDialog) {
          revealedDialog.removeAttribute("aria-hidden");
          revealedDialog.inert = false;
        }
        restoreDialogFocus(restoreFocusRef.current);
      }
      restoreFocusRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog || !isTopDialog(dialog)) return;
      trapDialogTab(dialog, event);
      if (isDialogDismissKey(event.key, !closeDisabled)) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeDisabled, onClose, open]);

  useEffect(() => {
    if (!open) return;
    return bodyScrollLocks.acquire(document.body);
  }, [open]);

  if (!open) return null;

  return (
    <div
      // 固定ボトムナビも z-50 のため、同値だと DOM 順で後に来るナビが上に乗り、
      // モバイルでモーダルのフッターボタン（キャンセル等）がタップできなくなる。
      // モーダルはナビより必ず上に置く。
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      onClick={dismissOnBackdrop && !closeDisabled ? onClose : undefined}
    >
      <div
        ref={dialogRef}
        className={`w-full ${maxWidth} flex flex-col rounded-t-[8px] shadow-[0_8px_24px_rgba(0,0,0,0.5)] sm:rounded-[3px]`}
        style={{ background: "var(--surface-3)", maxHeight: "92dvh" }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={closeDisabled ? "true" : undefined}
        tabIndex={-1}
      >
        <div className="flex flex-shrink-0 items-start justify-between gap-4 px-4 pb-4 pt-5 sm:px-6">
          <h2 id={titleId} className="min-w-0 overflow-wrap-anywhere text-[18px] font-bold text-[color:var(--ink-1)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="閉じる"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] text-[color:var(--ink-3)] hover:bg-[color:var(--surface-4)] hover:text-[color:var(--ink-1)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            ×
          </button>
        </div>

        <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-2 text-[14px] text-[color:var(--admin-text-muted)] sm:px-6">
          {children}
        </div>

        <div data-dialog-toast-viewport className="max-h-[25dvh] flex-shrink-0 overflow-y-auto px-4 py-2 empty:hidden sm:px-6" />

        {footer && (
          <div className="flex flex-shrink-0 flex-col-reverse gap-2 border-t border-[color:var(--line)] px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:px-6">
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
  closeDisabled = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => unknown;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  closeDisabled?: boolean;
}) {
  const [confirmPending, setConfirmPending] = useState(false);
  const controllerRef = useRef<ConfirmActionController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createConfirmActionController(setConfirmPending);
  }
  const controller = controllerRef.current;
  const processing = closeDisabled || confirmPending;

  useEffect(() => {
    controller.setMounted(true);
    return () => controller.setMounted(false);
  }, [controller]);

  const handleConfirm = async () => {
    await controller.run(processing, onConfirm);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      closeDisabled={processing}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={processing} onClick={onClose}>
            キャンセル
          </Button>
          <Button
            type="button"
            variant={confirmVariant}
            disabled={processing}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p>{description}</p>
    </Modal>
  );
}
