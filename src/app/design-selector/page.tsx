"use client";

import dynamic from "next/dynamic";

const DesignSelectorContent = dynamic(
  () => import("./DesignSelectorContent"),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-[#07090e] text-white flex items-center justify-center font-sans">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-[#E8192C] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[14px] font-bold">デモ画面を読み込み中...</p>
        </div>
      </div>
    ),
  }
);

export default function DesignSelectorPage() {
  return <DesignSelectorContent />;
}
