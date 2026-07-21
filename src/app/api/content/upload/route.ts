import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { requireAdmin } from "@/lib/auth/require-role";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const FILE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin();

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "画像ファイルは10MB以下にしてください" },
        { status: 400 },
      );
    }

    const image = formData.get("image");
    if (!(image instanceof File) || image.size === 0) {
      return NextResponse.json(
        { error: "アップロードする画像を選択してください" },
        { status: 400 },
      );
    }

    const extension = FILE_EXTENSIONS[image.type];
    if (!extension) {
      return NextResponse.json(
        { error: "JPEG・PNG・WebP形式の画像を選択してください" },
        { status: 400 },
      );
    }
    if (image.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "画像ファイルは10MB以下にしてください" },
        { status: 400 },
      );
    }

    const key = `content/${admin.id}/${nanoid(18)}.${extension}`;
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage
      .from(KYC_BUCKET)
      .upload(key, Buffer.from(await image.arrayBuffer()), {
        contentType: image.type,
        cacheControl: "31536000",
        upsert: false,
      });

    if (error) {
      return NextResponse.json(
        { error: `画像のアップロードに失敗しました: ${error.message}` },
        { status: 500 },
      );
    }

    const imageUrl = `/api/content/image?key=${encodeURIComponent(key)}`;
    return NextResponse.json({ success: true, imageUrl });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "画像のアップロードに失敗しました",
      },
      { status: 500 },
    );
  }
}
