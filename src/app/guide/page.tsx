import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { GuideBody } from "./guide-body";

export const metadata = {
  title: "使い方 | Poker Banana",
  description:
    "稼働の記録からポイントの貯まり方、QRでのポイント決済まで。プレイヤー・店舗スタッフ・管理者の全画面を、スマホ／PCそれぞれの実際の画面で説明します。",
};

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-[1000px] px-4 pb-20 sm:px-6">
        <GuideBody />
      </main>
      <SiteFooter />
    </div>
  );
}
