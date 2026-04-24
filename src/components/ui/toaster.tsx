"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

type ToastTone = "info" | "success" | "warning" | "danger";
type Toast = { id: number; text: string; tone: ToastTone };

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    function onShow(e: Event) {
      const ce = e as CustomEvent<{ text: string; tone: ToastTone }>;
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, ...ce.detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    }
    window.addEventListener("toast", onShow as EventListener);
    return () => window.removeEventListener("toast", onShow as EventListener);
  }, []);

  return (
    <div className="fixed z-50 bottom-4 right-4 flex flex-col gap-2 max-w-[90vw]">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "rounded-[2px] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.12)] text-[14px] font-bold",
            t.tone === "info" && "bg-[#2864f0] text-white",
            t.tone === "success" && "bg-[#00963c] text-white",
            t.tone === "warning" && "bg-[#4B5563] text-[#E5E7EB]",
            t.tone === "danger" && "bg-[#dc1e32] text-white"
          )}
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
