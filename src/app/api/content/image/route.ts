import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";

export const runtime = "nodejs";

const CONTENT_IMAGE_KEY =
  /^content\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:jpg|png|webp)$/;

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!CONTENT_IMAGE_KEY.test(key)) {
    return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage
      .from(KYC_BUCKET)
      .download(key);

    if (error || !data) {
      return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
    }

    const extension = key.split(".").at(-1) ?? "";
    return new NextResponse(await data.arrayBuffer(), {
      headers: {
        "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "画像の読み込みに失敗しました" },
      { status: 500 },
    );
  }
}
