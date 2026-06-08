import type { Metadata } from "next";
import "./globals.css";
import { MockStoreProvider } from "@/lib/mock-store/provider";
import { SessionProvider } from "@/components/auth/session-provider";
import { Toaster } from "@/components/ui/toaster";
import { DesignSelectorFloatingButton } from "@/components/design-selector-floating-button";

export const metadata: Metadata = {
  title: "Poker Banana — 稼働管理システム",
  description: "海外ポーカールームでプレイする日本人プレイヤー向けの稼働・ポイント管理システム（モック）",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>
        <SessionProvider>
          <MockStoreProvider>
            {children}
            <Toaster />
            <DesignSelectorFloatingButton />
          </MockStoreProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
