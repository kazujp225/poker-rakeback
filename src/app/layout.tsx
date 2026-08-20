import type { Metadata } from "next";
import "./globals.css";
import { MockStoreProvider } from "@/lib/mock-store/provider";
import { SessionProvider } from "@/components/auth/session-provider";
import { Toaster } from "@/components/ui/toaster";
import { I18nProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Poker Banana — 稼働管理システム",
  description: "海外ポーカールームでプレイする日本人プレイヤー向けの稼働・ポイント管理システム（モック）",
};

import { GlobalErrorListener } from "@/components/global-error-listener";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body suppressHydrationWarning>
        <GlobalErrorListener />
        <SessionProvider>
          <I18nProvider>
            <MockStoreProvider>
              {children}
              <Toaster />
            </MockStoreProvider>
          </I18nProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
