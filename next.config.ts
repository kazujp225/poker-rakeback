import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 複数のエージェント/検証ビルドが同じ .next を奪い合うと、稼働中の dev サーバーが
  // マニフェストを見失って全ページ 404/500 になる。NEXT_DIST_DIR で退避できるようにする。
  // 未設定なら既定の .next のまま（本番ビルドの挙動は変わらない）。
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // 開発インジケーターは既定で左下に出るが、管理コンソールのサイドバーと重なって
  // 最下部のメニュー項目が押せなくなるため右下へ寄せる。
  devIndicators: {
    position: "bottom-right",
  },
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["pg", "@prisma/client", ".prisma/client"],
};

export default nextConfig;
