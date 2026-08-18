"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import {
  SEMANTIC_TONE_STYLES,
  type SemanticTone,
} from "@/lib/theme";

type ToastTone = Exclude<SemanticTone, "neutral">;
type Toast = { id: string; text: string; tone: ToastTone };

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    function onShow(e: Event) {
      const ce = e as CustomEvent<{ text: string; tone: ToastTone }>;
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, ...ce.detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    }
    window.addEventListener("toast", onShow as EventListener);
    return () => window.removeEventListener("toast", onShow as EventListener);
  }, []);

  return (
    <div className="fixed z-50 bottom-4 right-4 flex flex-col gap-2 max-w-[90vw]" aria-label="通知">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === "danger" ? "alert" : "status"}
          aria-live={t.tone === "danger" ? "assertive" : "polite"}
          aria-atomic="true"
          data-tone={t.tone}
          className={cn(
            "ui-toast rounded-[2px] border border-l-[3px] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.32)] text-[14px] font-bold"
          )}
          style={SEMANTIC_TONE_STYLES[t.tone]}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function toast(text: string, tone: ToastTone = "info") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("toast", { detail: { text, tone } }));
}
