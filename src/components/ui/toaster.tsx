"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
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
  const pathname = usePathname();
  const [bottom, setBottom] = useState(16);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const viewport = useSyncExternalStore(subscribeDialogToastViewport, getDialogToastViewport, () => null);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function onShow(e: Event) {
      const ce = e as CustomEvent<{ text: string; tone: ToastTone; durationMs?: number }>;
      const { text, tone, durationMs } = ce.detail;
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, text, tone }]);
      // 既定は4秒で自動的に閉じる。配置の検証のように通知を出したままにしたい
      // 場合だけ durationMs で表示時間を延ばせる。
      const timer = setTimeout(() => {
        timers.delete(timer);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, typeof durationMs === "number" && durationMs > 0 ? durationMs : 4000);
      timers.add(timer);
    }
    window.addEventListener("toast", onShow as EventListener);
    return () => {
      window.removeEventListener("toast", onShow as EventListener);
      timers.forEach(clearTimeout);
    };
  }, []);

  useLayoutEffect(() => {
    if (viewport || toasts.length === 0) return;
    let bars: HTMLElement[] = [];
    let pendingFrame: number | null = null;
    const updatePosition = () => {
      let inset = 16;
      for (const bar of bars) {
        const rect = bar.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight) {
          inset = Math.max(inset, window.innerHeight - rect.top + 16);
        }
      }
      setBottom(inset);
    };
    // Include the player's changing session-status bar and safe-area padding.
    const observer = new ResizeObserver(() => {
      if (pendingFrame !== null) return;
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = null;
        updatePosition();
      });
    });
    const syncBars = () => {
      const next = [...document.querySelectorAll<HTMLElement>("[data-admin-bottom-nav], [data-app-bottom-bar]")];
      if (next.length === bars.length && next.every((bar, index) => bar === bars[index])) return;
      bars.filter(bar => !next.includes(bar)).forEach(bar => observer.unobserve(bar));
      next.filter(bar => !bars.includes(bar)).forEach(bar => observer.observe(bar));
      bars = next;
      updatePosition();
    };
    // Auth gates can mount or replace the frame after a notification is shown.
    const frameObserver = new MutationObserver(syncBars);
    frameObserver.observe(document.body, { childList: true, subtree: true });
    syncBars();
    window.addEventListener("resize", updatePosition);
    updatePosition();
    return () => {
      frameObserver.disconnect();
      observer.disconnect();
      if (pendingFrame !== null) window.cancelAnimationFrame(pendingFrame);
      window.removeEventListener("resize", updatePosition);
    };
  }, [pathname, viewport, toasts.length]);

  if (toasts.length === 0) return null;
  // モーダル内では専用の領域を使い、通知が操作ボタンを覆わないようにする。
  const notices = (
    <div className={viewport ? "flex flex-col gap-2" : "pointer-events-none fixed z-[70] right-4 flex flex-col gap-2 max-w-[90vw]"} style={viewport ? undefined : { bottom }} role="region" aria-label="通知" tabIndex={viewport ? 0 : undefined}>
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
