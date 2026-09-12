import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/require-role";
import {
  getSupabaseAdmin,
  isSupabaseTimeoutError,
  KYC_BUCKET,
  SUPABASE_TIMEOUT_USER_MESSAGE,
} from "@/lib/supabase-storage";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();

    const key = req.nextUrl.searchParams.get("key");
    if (!key) {
      return NextResponse.json({ error: "key is required" }, { status: 400 });
    }

    // Validate key format to prevent path traversal
    if (key.includes("..") || key.startsWith("/")) {
      return NextResponse.json({ error: "invalid key" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage
      .from(KYC_BUCKET)
      .createSignedUrl(key, 300);

    if (isSupabaseTimeoutError(error)) {
      return NextResponse.json(
        { error: SUPABASE_TIMEOUT_USER_MESSAGE },
        { status: 504 },
      );
    }
    if (isStorageNotFound(error)) {
      console.warn("[api/kyc/image] object not found", (error as { message?: unknown }).message);
      return NextResponse.json({ error: "画像が見つかりません" }, { status: 404 });
    }
    if (error || !data?.signedUrl) {
      console.error("[api/kyc/image] createSignedUrl failed", error);
      return NextResponse.json(
        { error: "署名付きURLの生成に失敗しました" },
        { status: 500 }
      );
    }

    return NextResponse.json({ url: data.signedUrl });
  } catch (error) {
    if (isSupabaseTimeoutError(error)) {
      return NextResponse.json(
        { error: SUPABASE_TIMEOUT_USER_MESSAGE },
        { status: 504 },
      );
    }
    return apiErrorResponse("api/kyc/image", error);
  }
}

// Supabase Storage は存在しないキーを 400/404 +「Object not found」で返す。
// 「Bucket not found」（設定ミス）は 404 に丸めず 500 としてログに残す。
function isStorageNotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { statusCode, status, message } = error as { statusCode?: unknown; status?: unknown; message?: unknown };
  if (typeof message === "string" && /bucket/i.test(message)) return false;
  return String(statusCode) === "404" || status === 404 || (typeof message === "string" && /object not found/i.test(message));
}
