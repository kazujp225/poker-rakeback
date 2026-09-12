import type { NextConfig } from "next";
import { resolveAuthOrigin } from "./src/lib/auth-origin";

const authOrigin = new URL(resolveAuthOrigin());

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), geolocation=(), microphone=()",
  },
  ...(process.env.NODE_ENV === "production"
    ? [
        {
          key: "Content-Security-Policy-Report-Only",
          value: contentSecurityPolicy,
        },
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 複数のエージェント/検証ビルドが同じ .next を奪い合うと、稼働中の dev サーバーが
  // マニフェストを見失って全ページ 404/500 になる。NEXT_DIST_DIR で退避できるようにする。
  // 未設定なら既定の .next のまま（本番ビルドの挙動は変わらない）。
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // 開発ツールの丸い「N」がモバイルの固定ナビに重なり、タップを奪うため非表示にする。
  // コンパイル状況はターミナルのdevログで確認する。
  devIndicators: false,
  // 既定値より長く主要画面を保持しつつ、全ロールの画面を抱え込んで
  // Webpackがメモリ上限に達し自動再起動することは避ける。
  onDemandEntries: {
    maxInactiveAge: 10 * 60 * 1000,
    pagesBufferLength: 12,
  },
  images: {
    unoptimized: true,
  },
  experimental: {
    middlewareClientMaxBodySize: 12 * 1024 * 1024,
    serverActions: {
      allowedOrigins: [authOrigin.host],
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // 認証付き API の応答をブラウザ・共有キャッシュに残さない。
      // 意図的にキャッシュさせる公開ルート（content/sections・content/image）は各ルートの指定に任せる。
      {
        source: "/api/:path((?!content/(?:sections|image|published)$).*)",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
  serverExternalPackages: ["pg", "@prisma/client", ".prisma/client"],
};

export default nextConfig;
