import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { nanoid } from "nanoid";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { s3, getS3Bucket } from "@/lib/s3";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(req: NextRequest) {
  try {
    const user = await requirePlayer();
    const playerId = user.id;

    const formData = await req.formData();
    const passportFile = formData.get("passport") as File | null;
    const selfieFile = formData.get("selfie") as File | null;

    if (!passportFile) {
      return NextResponse.json(
        { error: "パスポート画像は必須です" },
        { status: 400 }
      );
    }

    if (!ALLOWED_TYPES.has(passportFile.type)) {
      return NextResponse.json(
        { error: "JPEG / PNG / WebP のみ対応しています" },
        { status: 400 }
      );
    }
    if (passportFile.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "ファイルは10MB以下にしてください" },
        { status: 400 }
      );
    }

    if (selfieFile) {
      if (!ALLOWED_TYPES.has(selfieFile.type)) {
        return NextResponse.json(
          { error: "セルフィー: JPEG / PNG / WebP のみ対応しています" },
          { status: 400 }
        );
      }
      if (selfieFile.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: "セルフィー: ファイルは10MB以下にしてください" },
          { status: 400 }
        );
      }
    }

    const bucket = getS3Bucket();
    const uid = nanoid(12);
    const ext = (file: File) => {
      const parts = file.name.split(".");
      return parts.length > 1 ? parts[parts.length - 1] : "jpg";
    };

    // Upload passport
    const passportKey = `kyc/${playerId}/${uid}-passport.${ext(passportFile)}`;
    const passportBuffer = Buffer.from(await passportFile.arrayBuffer());
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: passportKey,
        Body: passportBuffer,
        ContentType: passportFile.type,
      })
    );

    // Upload selfie (if provided)
    let selfieKey: string | undefined;
    if (selfieFile) {
      selfieKey = `kyc/${playerId}/${uid}-selfie.${ext(selfieFile)}`;
      const selfieBuffer = Buffer.from(await selfieFile.arrayBuffer());
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: selfieKey,
          Body: selfieBuffer,
          ContentType: selfieFile.type,
        })
      );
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
