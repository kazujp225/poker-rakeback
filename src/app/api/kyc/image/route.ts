import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";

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

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: error?.message ?? "署名付きURLの生成に失敗しました" },
        { status: 500 }
      );
    }

    return NextResponse.json({ url: data.signedUrl });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "画像URLの取得に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
