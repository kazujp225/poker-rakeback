const PUBLIC_IMAGE_KEY = /^content\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:jpg|png|webp)$/;

export const PUBLIC_IMAGE_WIDTHS = [160, 480, 960, 1600] as const;
export type PublicImageWidth = (typeof PUBLIC_IMAGE_WIDTHS)[number];

export function isPublicImageKey(key: string): boolean {
  return PUBLIC_IMAGE_KEY.test(key);
}

/** Only our registered public content images may use the thumbnail endpoint. */
export function publicImageUrl(src: string, width: PublicImageWidth): string {
  if (!src.startsWith("/api/content/image?")) return src;
  const url = new URL(src, "https://content-image.invalid");
  const key = url.searchParams.get("key") ?? "";
  if (!isPublicImageKey(key)) return src;
  return `/api/content/image?key=${encodeURIComponent(key)}&w=${width}`;
}
