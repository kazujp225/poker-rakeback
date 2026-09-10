"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { getDialogToastViewport, subscribeDialogToastViewport } from "./dialog-toast-viewport";
import { cn } from "@/lib/cn";
import {
  SEMANTIC_TONE_STYLES,
  type SemanticTone,
} from "@/lib/theme";

type ToastTone = Exclude<SemanticTone, "neutral">;
type Toast = { id: string; text: string; tone: ToastTone };

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const viewport = useSyncExternalStore(subscribeDialogToastViewport, getDialogToastViewport, () => null);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function onShow(e: Event) {
      const ce = e as CustomEvent<{ text: string; tone: ToastTone }>;
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, ...ce.detail }]);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
      timers.add(timer);
    }
    window.addEventListener("toast", onShow as EventListener);
    return () => {
      window.removeEventListener("toast", onShow as EventListener);
      timers.forEach(clearTimeout);
    };
  }, []);

  if (toasts.length === 0) return null;
  // モーダル内では専用の領域を使い、通知が操作ボタンを覆わないようにする。
  const notices = (
    <div className={viewport ? "flex flex-col gap-2" : "fixed z-[70] bottom-4 right-4 flex flex-col gap-2 max-w-[90vw]"} role="region" aria-label="通知" tabIndex={viewport ? 0 : undefined}>
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === "danger" ? "alert" : "status"}
          aria-live={t.tone === "danger" ? "assertive" : "polite"}
          aria-atomic="true"
          data-tone={t.tone}
          className={cn(
            "ui-toast rounded-[2px] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)] text-[14px] font-bold",
            t.tone === "info" && "bg-[#2864f0] text-white",
            t.tone === "success" && "bg-[#00963c] text-white",
            t.tone === "warning" && "bg-[color:var(--line-strong)] text-[color:var(--ink-1)]",
            t.tone === "danger" && "bg-[#dc1e32] text-white"
          )}
          style={{
            "--semantic-background": SEMANTIC_TONE_STYLES[t.tone].backgroundColor,
            "--semantic-color": SEMANTIC_TONE_STYLES[t.tone].color,
            "--semantic-border": SEMANTIC_TONE_STYLES[t.tone].borderColor,
          } as CSSProperties}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
  return viewport ? createPortal(notices, viewport) : notices;
}

export function toast(text: string, tone: ToastTone = "info") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("toast", { detail: { text, tone } }));
}
