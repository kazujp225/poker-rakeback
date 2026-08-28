import Image from "next/image";

// Poker Banana の共通ロゴ。ログイン前後を問わず全ヘッダー・フッターで使う。
// 差し替えるときは public/images/logo-poker-banana.png を置き換えるだけでよい。

export const BRAND_LOGO_SRC = "/images/logo-poker-banana.png";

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
