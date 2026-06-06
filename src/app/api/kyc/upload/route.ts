import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function validateFile(
  file: File,
  label: string
): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return `${label}: JPEG / PNG / WebP のみ対応しています`;
  }
  if (file.size > MAX_FILE_SIZE) {
    return `${label}: ファイルは10MB以下にしてください`;
  }
  return null;
}

function fileExt(file: File): string {
  const parts = file.name.split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "jpg";
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePlayer();
    const playerId = user.id;

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "ファイルは10MB以下にしてください" },
        { status: 400 }
      );
    }
    const passportFile = formData.get("passport") as File | null;
    const selfieFile = formData.get("selfie") as File | null;

    if (!passportFile) {
      return NextResponse.json(
        { error: "パスポート画像は必須です" },
        { status: 400 }
      );
    }

    const passportErr = validateFile(passportFile, "パスポート");
    if (passportErr) {
      return NextResponse.json({ error: passportErr }, { status: 400 });
    }

    if (selfieFile) {
      const selfieErr = validateFile(selfieFile, "セルフィー");
      if (selfieErr) {
        return NextResponse.json({ error: selfieErr }, { status: 400 });
      }
    }

    const uid = nanoid(12);

    // Upload passport to Supabase Storage
    const passportKey = `${playerId}/${uid}-passport.${fileExt(passportFile)}`;
    const passportBuffer = Buffer.from(await passportFile.arrayBuffer());
    const supabase = getSupabaseAdmin();

    const { error: passportUploadErr } = await supabase.storage
      .from(KYC_BUCKET)
      .upload(passportKey, passportBuffer, {
        contentType: passportFile.type,
        upsert: false,
      });

    if (passportUploadErr) {
      return NextResponse.json(
        { error: `パスポートのアップロードに失敗: ${passportUploadErr.message}` },
        { status: 500 }
      );
    }

    // Upload selfie (if provided)
    let selfieKey: string | undefined;
    if (selfieFile) {
      selfieKey = `${playerId}/${uid}-selfie.${fileExt(selfieFile)}`;
      const selfieBuffer = Buffer.from(await selfieFile.arrayBuffer());
      const { error: selfieUploadErr } = await supabase.storage
        .from(KYC_BUCKET)
        .upload(selfieKey, selfieBuffer, {
          contentType: selfieFile.type,
          upsert: false,
        });

      if (selfieUploadErr) {
        return NextResponse.json(
          { error: `セルフィーのアップロードに失敗: ${selfieUploadErr.message}` },
          { status: 500 }
        );
      }
    }

    // Create DB record
    const kyc = await db.kycVerification.create({
      data: {
        playerId,
        passportImageKey: passportKey,
        selfieImageKey: selfieKey,
        status: "pending",
      },
    });

    return NextResponse.json({ success: true, id: kyc.id });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "アップロードに失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
