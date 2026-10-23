import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "@/components/auth/session-provider";
import { MockStoreProvider } from "@/lib/mock-store/provider";
import { Toaster } from "@/components/ui/toaster";
import { I18nProvider } from "@/lib/i18n";
import { GlobalErrorListener } from "@/components/global-error-listener";
import { ThemeModeProvider } from "@/lib/theme-mode";
import { RESTORE_THEME_BEFORE_PAINT } from "@/lib/theme-storage";
import { resolveAuthOrigin } from "@/lib/auth-origin";

export const metadata: Metadata = {
  metadataBase: new URL(resolveAuthOrigin()),
  title: "Poker Banana — 稼働管理システム",
  description: "海外ポーカールームでプレイするプレイヤー向けの稼働・ポイント管理システム",
  openGraph: {
    title: "Poker Banana — 稼働管理システム",
    description: "海外ポーカールームでプレイするプレイヤー向けの稼働・ポイント管理システム",
    siteName: "Poker Banana",
    locale: "ja_JP",
    type: "website",
    images: [{
      url: "/images/logo-poker-banana.png",
      width: 947,
      height: 908,
      alt: "Poker Banana — バナナを持つサルのスペードロゴ",
    }],
  },
  twitter: {
    card: "summary",
    images: ["/images/logo-poker-banana-square.png"],
  },
};

const restoreLocaleBeforePaint = `try{const locale=localStorage.getItem("locale");if(["en","zh","hk","ko"].includes(locale)){document.documentElement.dataset.i18nPending=locale;setTimeout(()=>{if(document.documentElement.dataset.i18nPending===locale)delete document.documentElement.dataset.i18nPending},8000)}}catch{}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {/* head には自前の要素を置かない。head は Next.js が chunk の <script async> を
            差し込み、読み込み完了後に取り除く領域で、その出し入れが hydration 中に挟まると
            React が head の走査位置を見失い React #418 (server rendered HTML didn't match)
            になる。描画前に走らせたい style/script は body の先頭に置けば、最初の本文が
            描画される前に適用されるので効果は変わらない。 */}
        {/* 初回だけ翻訳前の表示を隠し、言語切替の通信待機中は既存画面を操作可能に保つ。 */}
        <style>{`html[data-i18n-pending]:not([data-i18n-pending="ja"]):not([data-i18n-locale]) body{visibility:hidden}`}</style>
        <script dangerouslySetInnerHTML={{ __html: restoreLocaleBeforePaint }} />
        {/* 保存済みの配色を描画前に反映して、ダーク→ライトのちらつきを防ぐ */}
        <script dangerouslySetInnerHTML={{ __html: RESTORE_THEME_BEFORE_PAINT }} />
        <GlobalErrorListener />
        <SessionProvider>
          <ThemeModeProvider>
          <I18nProvider>
            <MockStoreProvider>
              {children}
              <Toaster />
            </MockStoreProvider>
          </I18nProvider>
          </ThemeModeProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
