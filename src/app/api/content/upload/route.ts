import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { uploadWithCleanup } from "@/lib/storage/upload-with-cleanup";
import { AuthError, requireAdmin } from "@/lib/auth/require-role";
import {
  readMultipartFormData,
  UploadRequestError,
} from "@/lib/api/body-guard";
import {
  assertImageUploadLimits,
  ImageNormalizationError,
  normalizeImageFile,
} from "@/lib/storage/image-normalization";
import {
  enforceUploadRateLimit,
  UploadRateLimitError,
} from "@/lib/security/upload-rate-limit";
import {
  getSupabaseAdmin,
  isSupabaseTimeoutError,
  KYC_BUCKET,
  SUPABASE_TIMEOUT_USER_MESSAGE,
} from "@/lib/supabase-storage";
import {
  saveLocalContentImage,
  usesLocalContentImageStorage,
} from "@/lib/storage/local-content-images";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    await enforceUploadRateLimit(
      { role: admin.role, id: admin.id },
      request,
    );

    const formData = await readMultipartFormData(request);
    assertImageUploadLimits(formData, 1);

    const image = formData.get("image");
    if (!(image instanceof File) || image.size === 0) {
      return NextResponse.json(
        { error: "アップロードする画像を選択してください" },
        { status: 400 },
      );
    }

    const normalized = await normalizeImageFile(image);

    const key = `content/${admin.id}/${nanoid(18)}.${normalized.extension}`;
    const imageUrl = `/api/content/image?key=${encodeURIComponent(key)}`;

    if (usesLocalContentImageStorage()) {
      await saveLocalContentImage(key, normalized.buffer);
      return NextResponse.json({ success: true, imageUrl });
    }

    const supabase = getSupabaseAdmin();
    const { error } = await uploadWithCleanup(key, () => supabase.storage
      .from(KYC_BUCKET)
      .upload(key, normalized.buffer, {
        contentType: normalized.contentType,
        cacheControl: "31536000",
        upsert: false,
      }));

    if (error) {
      if (isSupabaseTimeoutError(error)) {
        return NextResponse.json(
          { error: SUPABASE_TIMEOUT_USER_MESSAGE },
          { status: 504 },
        );
      }
      return NextResponse.json(
        { error: "画像のアップロードに失敗しました" },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, imageUrl });
  } catch (error) {
    if (error instanceof AuthError) {
      const status = error.statusCode === 403 ? 403 : 401;
      const message =
        status === 403 ? "この操作の権限がありません" : "認証が必要です";
      return NextResponse.json({ error: message }, { status });
    }
    if (error instanceof UploadRateLimitError) {
      const headers = error.retryAfterSeconds
        ? { "Retry-After": String(error.retryAfterSeconds) }
        : undefined;
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers },
      );
    }
    if (
      error instanceof UploadRequestError ||
      error instanceof ImageNormalizationError
    ) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (isSupabaseTimeoutError(error)) {
      return NextResponse.json(
        { error: SUPABASE_TIMEOUT_USER_MESSAGE },
        { status: 504 },
      );
    }
    return NextResponse.json(
      { error: "画像のアップロードに失敗しました" },
      { status: 500 },
    );
  }
}
