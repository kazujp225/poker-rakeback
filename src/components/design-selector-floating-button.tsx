"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function DesignSelectorFloatingButton() {
  const pathname = usePathname();

  // デザインセレクターページ自体や、認証など一部のページでは表示しない
  if (pathname === "/design-selector" || pathname?.startsWith("/api")) {
    return null;
  }

  return (
    <div className="fixed bottom-6 right-6 z-[9999]">
      <Link
        href="/design-selector"
        className="flex items-center gap-2 px-4 py-3 rounded-full bg-[var(--theme-primary,#E8192C)] text-white font-bold text-[13px] shadow-[0_4px_20px_rgba(0,0,0,0.4)] border border-white/20 hover:scale-105 active:scale-95 transition-all duration-200"
      >
        <span className="text-[16px]">🎨</span>
        <span>デザイン選択に戻る</span>
      </Link>
    </div>
  );
}
