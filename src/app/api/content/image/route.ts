import { NextRequest, NextResponse } from "next/server";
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

export const runtime = "nodejs";

const CONTENT_IMAGE_KEY =
  /^content\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:jpg|png|webp)$/;

const SIGNED_URL_TTL_SECONDS = 3600;

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!CONTENT_IMAGE_KEY.test(key)) {
    return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
  }

  // DB に登録済みの画像キーだけを署名対象にする（任意キーの露出を防ぐ）。
  // 保存形は upload ルートが作る `/api/content/image?key=<encodeURIComponent(key)>` で、
  // contains 検索だと別URLの部分一致を通してしまうため完全一致で照合する。
  const registeredUrls = [
    `/api/content/image?key=${encodeURIComponent(key)}`,
    `/api/content/image?key=${key}`,
  ];
  const [registeredContent, registeredRoom, registeredTournament] = await Promise.all([
    db.contentItem.findFirst({
      where: { imageUrl: { in: registeredUrls } },
      select: { id: true },
    }),
    db.pokerRoom.findFirst({
      where: { imageUrl: { in: registeredUrls } },
      select: { id: true },
    }),
    db.tournament.findFirst({
      where: { imageUrl: { in: registeredUrls } },
      select: { id: true },
    }),
  ]);
  // 商品写真は他の画像が見つからなかったときだけ探す。
  const registeredProduct =
    registeredContent || registeredRoom || registeredTournament
      ? null
      : await db.storeProduct.findFirst({
          where: { imageUrl: { in: registeredUrls } },
          select: { id: true },
        });
  if (!registeredContent && !registeredRoom && !registeredTournament && !registeredProduct) {
    return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
  }

  try {
    if (usesLocalContentImageStorage()) {
      const image = await readLocalContentImage(key);
      if (!image) {
        return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
      }
      return new NextResponse(new Uint8Array(image), {
        headers: {
          "Content-Type": localContentImageType(key),
          "Cache-Control": "private, max-age=3600",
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

    return NextResponse.redirect(data.signedUrl, 307);
  } catch (error) {
    console.error("[api/content/image]", error);
    return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
  }
}
