import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { uploadWithCleanup } from "@/lib/storage/upload-with-cleanup";
import { AuthError, requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { persistUploadedImages } from "@/lib/storage/persist-uploaded-images";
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
  removeStorageObjects,
} from "@/lib/supabase-storage";

const KYC_FILE_FIELDS = new Set(["passport", "selfie"]);

function hasInvalidFileFields(formData: FormData): boolean {
  const seen = new Set<string>();
  for (const [field, value] of formData.entries()) {
    if (!(value instanceof File)) continue;
    if (!KYC_FILE_FIELDS.has(field) || seen.has(field)) return true;
    seen.add(field);
  }
  return false;
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePlayer();
    const playerId = user.id;
    await enforceUploadRateLimit(
      { role: user.role, id: playerId },
      req,
    );

    const formData = await readMultipartFormData(req);
    assertImageUploadLimits(formData, 2);
    if (hasInvalidFileFields(formData)) {
      return NextResponse.json(
        { error: "アップロード項目が正しくありません" },
        { status: 400 },
      );
    }
    const passportFile = formData.get("passport");
    const selfieValue = formData.get("selfie");
    const selfieFile = selfieValue instanceof File ? selfieValue : null;

    if (!(passportFile instanceof File) || passportFile.size === 0) {
      return NextResponse.json(
        { error: "パスポート画像は必須です" },
        { status: 400 }
      );
    }

    const passport = await normalizeImageFile(passportFile);
    const selfie = selfieFile ? await normalizeImageFile(selfieFile) : null;

    // 審査中・承認済みの申請が既にあるなら二重申請を弾く（409）。
    const existingKyc = await db.kycVerification.findFirst({
      where: { playerId, status: { in: ["pending", "approved"] } },
      select: { id: true },
    });
    if (existingKyc) {
      return NextResponse.json(
        { error: "審査中または承認済みの本人確認申請があります" },
        { status: 409 },
      );
    }

    const uid = nanoid(12);

    // Upload passport to Supabase Storage
    const passportKey = `${playerId}/${uid}-passport.${passport.extension}`;
    const supabase = getSupabaseAdmin();

    const { error: passportUploadErr } = await uploadWithCleanup(passportKey, () => supabase.storage
      .from(KYC_BUCKET)
      .upload(passportKey, passport.buffer, {
        contentType: passport.contentType,
        upsert: false,
      }));

    if (passportUploadErr) {
      if (isSupabaseTimeoutError(passportUploadErr)) {
        return NextResponse.json(
          { error: SUPABASE_TIMEOUT_USER_MESSAGE },
          { status: 504 },
        );
      }
      return NextResponse.json(
        { error: "パスポートのアップロードに失敗しました" },
        { status: 500 }
      );
    }

    // Upload selfie (if provided)
    let selfieKey: string | undefined;
    if (selfie) {
      const key = `${playerId}/${uid}-selfie.${selfie.extension}`;
      selfieKey = key;
      const { error: selfieUploadErr } = await uploadWithCleanup(key, () => supabase.storage
        .from(KYC_BUCKET)
        .upload(key, selfie.buffer, {
          contentType: selfie.contentType,
          upsert: false,
        })).catch(async (error: unknown) => {
          await removeStorageObjects([passportKey]);
          throw error;
        });

      if (selfieUploadErr) {
        await removeStorageObjects([passportKey]);
        if (isSupabaseTimeoutError(selfieUploadErr)) {
          return NextResponse.json(
            { error: SUPABASE_TIMEOUT_USER_MESSAGE },
            { status: 504 },
          );
        }
        return NextResponse.json(
          { error: "セルフィーのアップロードに失敗しました" },
          { status: 500 }
        );
      }
    }

    const verificationId = nanoid();
    const kyc = await persistUploadedImages({
      kind: "kyc",
      playerId,
      imageKeys: [passportKey, selfieKey],
      findSaved: (tx) => tx.kycVerification.findFirst({ where: { id: verificationId, playerId } }),
      write: async (tx) => {
        // 同じプレイヤーをロックした後、アップロード中の別申請・承認を再確認する。
        const existing = await tx.kycVerification.findFirst({
          where: { playerId, status: { in: ["pending", "approved"] } },
          select: { id: true },
        });
        if (existing) return null;
        return tx.kycVerification.create({
          data: {
            id: verificationId,
            playerId,
            passportImageKey: passportKey,
            selfieImageKey: selfieKey,
            status: "pending",
          },
        });
      },
    });

    if (!kyc) {
      await removeStorageObjects([passportKey, selfieKey]);
      return NextResponse.json(
        { error: "審査中または承認済みの本人確認申請があります" },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true, id: kyc.id });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      (error as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "審査中または承認済みの本人確認申請があります" },
        { status: 409 },
      );
    }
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
      { error: "アップロードに失敗しました" },
      { status: 500 },
    );
  }
}
