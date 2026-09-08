import Image from "next/image";

// Poker Banana の共通ロゴ。ログイン前後を問わず全ヘッダー・フッターで使う。
// 表示用の軽量画像。元画像は public/images/logo-poker-banana.png に保持する。

export const BRAND_LOGO_SRC = "/images/logo-poker-banana.webp";

export function BrandLogo({
  size = 36,
  className = "",
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src={BRAND_LOGO_SRC}
      alt="Poker Banana"
      width={size}
      height={size}
      priority={priority}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
