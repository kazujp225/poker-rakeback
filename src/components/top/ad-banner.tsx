import Link from "next/link";
import { INK, BORDER } from "@/lib/theme";

/**
 * AdBanner — トップページ用広告スペース
 *
 * 将来的には props で src / href / alt を受け取り、
 * 実際の広告画像や外部リンクに差し替えられる設計。
 * 現時点はプレースホルダーとして表示。
 */
export function AdBanner({
  href = "/",
  label = "ADVERTISEMENT",
  description = "広告スペース — お問い合わせはこちらから",
}: {
  href?: string;
  label?: string;
  description?: string;
}) {
  return (
    <section className="px-4 pb-3 lg:px-3">
      <div className="mx-auto max-w-[820px] px-5">
        <Link href={href} className="block group">
          <div
            className="relative overflow-hidden rounded-[5px] border h-[90px] flex items-center justify-between px-5 transition-opacity group-hover:opacity-80"
            style={{
              borderColor: BORDER,
              background: "rgba(255,255,255,0.025)",
            }}
          >
            {/* 左: ラベル + 説明 */}
            <div>
              <p
                className="text-[9px] font-black tracking-[0.22em] mb-1"
                style={{ color: INK, opacity: 0.35 }}
              >
                {label}
              </p>
              <p className="text-[13px] font-bold" style={{ color: INK, opacity: 0.6 }}>
                {description}
              </p>
            </div>

            {/* 右: ダミーバナー枠 */}
            <div
              className="shrink-0 rounded-[3px] border w-[120px] h-[60px] flex items-center justify-center"
              style={{ borderColor: "rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.04)" }}
            >
              <span
                className="text-[10px] font-black tracking-[0.1em]"
                style={{ color: INK, opacity: 0.25 }}
              >
                AD
              </span>
            </div>

            {/* 斜めストライプ装飾（オプティカル） */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(-45deg, rgba(255,255,255,0.01) 0px, rgba(255,255,255,0.01) 1px, transparent 1px, transparent 8px)",
              }}
            />
          </div>
        </Link>
      </div>
    </section>
  );
}
