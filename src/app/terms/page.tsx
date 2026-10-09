import Link from "next/link";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";

export const metadata = { title: "利用規約 | Poker Banana" };

// 本文は未確定のため準備中として表示する。
// 法的文書を仮の内容で公開しないよう、あえて中身は置いていない。
export default function Page() {
  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h1 className="text-[26px] font-black text-[color:var(--ink)] sm:text-[32px]">利用規約</h1>
        <p className="mt-6 text-[14px] leading-8 text-[color:var(--ink-3)]">
          現在準備中です。内容が確定次第、こちらに掲載します。
        </p>
        <p className="mt-4 text-[14px] leading-8">
          会員限定特典とBanana Pointについては
          <Link href="/terms/banana-point" className="font-bold underline underline-offset-2">
            「会員限定特典・Banana Point利用規約」
          </Link>
          をご確認ください。
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
