import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireAdmin } from "@/lib/auth/require-role";
import { s3, getS3Bucket } from "@/lib/s3";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();

    const key = req.nextUrl.searchParams.get("key");
    if (!key) {
      return NextResponse.json({ error: "key is required" }, { status: 400 });
    }

    // Validate key starts with kyc/ to prevent arbitrary S3 access
    if (!key.startsWith("kyc/")) {
      return NextResponse.json({ error: "invalid key" }, { status: 400 });
    }

    const bucket = getS3Bucket();
    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    const url = await getSignedUrl(s3, command, { expiresIn: 300 });

    return NextResponse.json({ url });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "画像URLの取得に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
