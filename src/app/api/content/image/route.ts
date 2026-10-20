import { NextRequest, NextResponse } from "next/server";
import { Readable } from "node:stream";
import {
  getSupabaseAdmin,
  isSupabaseTimeoutError,
  KYC_BUCKET,
  SUPABASE_TIMEOUT_USER_MESSAGE,
} from "@/lib/supabase-storage";
import { db } from "@/lib/db";
import {
  localContentImageType,
  readLocalContentImage,
  usesLocalContentImageStorage,
} from "@/lib/storage/local-content-images";
import { isPublicImageKey, PUBLIC_IMAGE_WIDTHS, type PublicImageWidth } from "@/lib/storage/public-image-url";
import { publicImageSource, publicImageVariant } from "@/lib/storage/public-image-variants";

export const runtime = "nodejs";

const SIGNED_URL_TTL_SECONDS = 3600;
const IMAGE_CACHE_CONTROL = "private, max-age=300";

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!isPublicImageKey(key)) {
    return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
  }
  const requestedWidth = request.nextUrl.searchParams.get("w");
  const width = requestedWidth === null ? null : Number(requestedWidth);
  if (width !== null && (!PUBLIC_IMAGE_WIDTHS.includes(width as PublicImageWidth) || String(width) !== requestedWidth)) {
    return NextResponse.json({ error: "画像サイズが不正です" }, { status: 400 });
  }

  // DB に登録済みの画像キーだけを署名対象にする（任意キーの露出を防ぐ）。
  // 保存形は upload ルートが作る `/api/content/image?key=<encodeURIComponent(key)>` で、
  // contains 検索だと別URLの部分一致を通してしまうため完全一致で照合する。
  const registeredUrls = [
    `/api/content/image?key=${encodeURIComponent(key)}`,
    `/api/content/image?key=${key}`,
  ];
  try {
    // One round trip instead of 3–4 connections per image. Never cache this check:
    // deleted/unregistered images must not be resurrected from the variant cache.
    const [registration] = await db.$queryRaw<Array<{ registered: boolean }>>`
      SELECT (
        EXISTS (SELECT 1 FROM content_items WHERE "imageUrl" IN (${registeredUrls[0]}, ${registeredUrls[1]}))
        OR EXISTS (SELECT 1 FROM poker_rooms WHERE "imageUrl" IN (${registeredUrls[0]}, ${registeredUrls[1]}))
        OR EXISTS (SELECT 1 FROM tournaments WHERE "imageUrl" IN (${registeredUrls[0]}, ${registeredUrls[1]}))
        OR EXISTS (SELECT 1 FROM store_products WHERE "imageUrl" IN (${registeredUrls[0]}, ${registeredUrls[1]}))
      ) AS registered
    `;
    if (!registration?.registered) {
      return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
    }

    if (width !== null) {
      try {
        const image = await publicImageVariant(key, width as PublicImageWidth, async () => {
          if (usesLocalContentImageStorage()) {
            const original = await readLocalContentImage(key);
            if (!original) throw new Error("Content image not found");
            return Readable.from(original);
          }
          const { data, error } = await getSupabaseAdmin().storage.from(KYC_BUCKET).createSignedUrl(key, SIGNED_URL_TTL_SECONDS);
          if (error) throw error;
          if (!data?.signedUrl) throw new Error("Content image not found");
          return publicImageSource(data.signedUrl, process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
        });
        return new NextResponse(new Uint8Array(image), {
          headers: {
            "Content-Type": "image/webp",
            "Cache-Control": IMAGE_CACHE_CONTROL,
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch (error) {
        if (isSupabaseTimeoutError(error)) throw error;
        // Disk/cache/transform congestion must not hide a previously viewable image.
        // Fall back to the existing original-image delivery path without exposing errors/URLs.
        console.warn("[api/content/image] serving original after thumbnail failure");
      }
    }

    if (usesLocalContentImageStorage()) {
      const image = await readLocalContentImage(key);
      if (!image) {
        return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
      }
      return new NextResponse(new Uint8Array(image), {
        headers: {
          "Content-Type": localContentImageType(key),
          "Cache-Control": IMAGE_CACHE_CONTROL,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const supabase = getSupabaseAdmin();
    // 全バイトを Node のメモリへ展開せず、署名URLへ 307 で逃がす。
    const { data, error } = await supabase.storage
      .from(KYC_BUCKET)
      .createSignedUrl(key, SIGNED_URL_TTL_SECONDS);

    if (isSupabaseTimeoutError(error)) {
      return NextResponse.json(
        { error: SUPABASE_TIMEOUT_USER_MESSAGE },
        { status: 504 },
      );
    }
    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
    }

    return NextResponse.redirect(data.signedUrl, { status: 307, headers: { "Cache-Control": IMAGE_CACHE_CONTROL } });
  } catch (error) {
    if (isSupabaseTimeoutError(error)) {
      return NextResponse.json({ error: SUPABASE_TIMEOUT_USER_MESSAGE }, { status: 504 });
    }
    // Signing/storage errors can include a signed URL; never log that capability.
    console.error("[api/content/image] image delivery failed");
    return NextResponse.json(
      { error: "画像の取得に失敗しました" },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
