import Link from "next/link";
import { PINK, BORDER } from "@/lib/theme";

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#0B0E11] text-[#E5E7EB]">
      <div
        className="max-w-md w-full rounded-2xl border p-6 text-center space-y-4 shadow-xl"
        style={{ borderColor: BORDER, background: "rgba(20,23,28,0.9)" }}
      >
        <div className="text-3xl">🔍</div>
        <h1 className="text-lg font-black text-white">ページが見つかりません</h1>
        <p className="text-xs text-gray-400 leading-relaxed">
          URL が変更されたか、削除された可能性があります。
        </p>
        <div className="flex flex-col gap-2 pt-2">
          <Link
            href="/"
            className="min-h-11 flex items-center justify-center rounded-[3px] text-[12px] font-black tracking-[0.1em] text-[#0B0E11]"
            style={{ background: PINK }}
          >
            トップへ戻る
          </Link>
          <Link
            href="/login"
            className="min-h-11 flex items-center justify-center rounded-[3px] border text-[12px] font-black tracking-[0.1em]"
            style={{ borderColor: BORDER }}
          >
            ログイン
          </Link>
        </div>
      </div>
    </div>
  );
}
