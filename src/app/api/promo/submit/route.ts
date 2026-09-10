import { NextRequest, NextResponse } from "next/server";
import { AuthError, requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { persistUploadedImages } from "@/lib/storage/persist-uploaded-images";
import {
  getSupabaseAdmin,
  isSupabaseTimeoutError,
  KYC_BUCKET,
  SUPABASE_TIMEOUT_USER_MESSAGE,
  removeStorageObjects,
} from "@/lib/supabase-storage";
import { nanoid } from "nanoid";
import { uploadWithCleanup } from "@/lib/storage/upload-with-cleanup";
import { zAlphaUpper, zIsoDate } from "@/lib/validations/common";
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
    const realName = formData.get("realName") as string;
    const promotionId = formData.get("promotionId");
    const countryId = formData.get("countryId");
    const visitStartDate = formData.get("visitStartDate");
    const visitEndDate = formData.get("visitEndDate");
    const passportFile = formData.get("passport");
    const flightFile = formData.get("flight");

    const parsedRealName = zAlphaUpper.safeParse(realName);
    if (!parsedRealName.success) {
      return NextResponse.json(
        { error: parsedRealName.error.issues[0]?.message ?? "本名を確認してください" },
        { status: 400 },
      );
    }

    if (
      typeof promotionId !== "string" || !promotionId.trim() || promotionId.length > 128 ||
      typeof countryId !== "string" || !countryId.trim() || countryId.length > 128 ||
      typeof visitStartDate !== "string" || typeof visitEndDate !== "string"
    ) {
      return NextResponse.json({ error: "必須項目が不足しています" }, { status: 400 });
    }
    if (!zIsoDate.safeParse(visitStartDate).success || !zIsoDate.safeParse(visitEndDate).success) {
      return NextResponse.json({ error: "日付形式が正しくありません" }, { status: 400 });
    }
    if (visitEndDate <= visitStartDate) {
      return NextResponse.json(
        { error: "終了日は開始日より後にしてください" },
        { status: 400 },
      );
    }
    const todayString = new Date().toISOString().slice(0, 10);
    if (visitStartDate < todayString) {
      return NextResponse.json(
        { error: "訪問予定日は今日以降を指定してください" },
        { status: 400 },
      );
    }
    if (
      !(passportFile instanceof File) ||
      passportFile.size === 0 ||
      !(flightFile instanceof File) ||
      flightFile.size === 0
    ) {
      return NextResponse.json({ error: "パスポートとフライトチケットの画像は必須です" }, { status: 400 });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const country = await db.country.findFirst({
      where: { id: countryId, status: "active" },
      select: { id: true },
    });
    if (!country) {
      return NextResponse.json({ error: "訪問予定国が見つかりません" }, { status: 400 });
    }

    const promotion = await db.contentItem.findFirst({
      where: {
        id: promotionId,
        kind: "promo",
        status: "active",
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: today } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: today } }] },
        ],
      },
      select: { id: true, targetAllRooms: true, targetRoomIds: true },
    });
    if (!promotion) {
      return NextResponse.json(
        { error: "この会員限定特典は現在申し込めません" },
        { status: 404 },
      );
    }

    if (!promotion.targetAllRooms) {
      const eligibleRoomCount = await db.pokerRoom.count({
        where: {
          id: { in: promotion.targetRoomIds },
          countryId,
          status: "active",
        },
      });
      if (eligibleRoomCount === 0) {
        return NextResponse.json(
          { error: "訪問予定国はこの会員限定特典の対象会場から選択してください" },
          { status: 400 },
        );
      }
    }

    const existing = await db.promoApplication.findFirst({
      where: {
        playerId,
        promotionId,
        adminStatus: { in: ["pending", "approved"] },
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "この会員限定特典にはすでに申し込み済みです" },
        { status: 409 },
      );
    }

    const passport = await normalizeImageFile(passportFile);
    const flight = await normalizeImageFile(flightFile);
    const uid = nanoid(12);
    const supabase = getSupabaseAdmin();

    // Upload passport
    const passportKey = `promo/${playerId}/${uid}-passport.${passport.extension}`;
    const { error: pErr } = await uploadWithCleanup(passportKey, () => supabase.storage
      .from(KYC_BUCKET)
      .upload(passportKey, passport.buffer, {
        contentType: passport.contentType,
      }));
    if (pErr) {
      if (isSupabaseTimeoutError(pErr)) {
        return NextResponse.json(
          { error: SUPABASE_TIMEOUT_USER_MESSAGE },
          { status: 504 },
        );
      }
      return NextResponse.json({ error: "パスポートアップロードに失敗しました" }, { status: 500 });
    }

    // Upload flight ticket
    const flightKey = `promo/${playerId}/${uid}-flight.${flight.extension}`;
    const { error: fErr } = await uploadWithCleanup(flightKey, () => supabase.storage
      .from(KYC_BUCKET)
      .upload(flightKey, flight.buffer, {
        contentType: flight.contentType,
      })).catch(async (error: unknown) => {
        await removeStorageObjects([passportKey]);
        throw error;
      });
    if (fErr) {
      await removeStorageObjects([passportKey]);
      if (isSupabaseTimeoutError(fErr)) {
        return NextResponse.json(
          { error: SUPABASE_TIMEOUT_USER_MESSAGE },
          { status: 504 },
        );
      }
      return NextResponse.json({ error: "フライトチケットアップロードに失敗しました" }, { status: 500 });
    }

    const applicationId = nanoid();
    const app = await persistUploadedImages({
      kind: "promo",
      playerId,
      imageKeys: [passportKey, flightKey],
      findSaved: (tx) => tx.promoApplication.findFirst({ where: { id: applicationId, playerId } }),
      write: async (tx) => {
      const created = await tx.promoApplication.create({
        data: {
          id: applicationId,
          playerId,
          promotionId,
          countryId,
          passportImageKey: passportKey,
          flightTicketImageKey: flightKey,
          visitStartDate,
          visitEndDate,
          adminStatus: "pending",
        },
      });

      // W-41: 店舗承認の行を同一トランザクションで作る。
      // 書き込み経路が無いと店舗承認UIも I-18 の自店スコープも常に空振りする。
      const promotion = await tx.contentItem.findUnique({
        where: { id: promotionId },
        select: { targetAllRooms: true, targetRoomIds: true },
      });
      // 指定店舗でも「active かつ申込国」で必ず再絞り込みする。
      // アーカイブ済み・別国の店舗に pending 行を作らない。
      const targetRooms = await tx.pokerRoom.findMany({
        where: {
          status: "active",
          countryId,
          ...(promotion?.targetAllRooms
            ? {}
            : { id: { in: promotion?.targetRoomIds ?? [] } }),
        },
        select: { id: true },
      });
      if (targetRooms.length > 0) {
        await tx.shopApproval.createMany({
          data: targetRooms.map((room: { id: string }) => ({
            promoApplicationId: created.id,
            roomId: room.id,
            shopStatus: "pending",
          })),
          skipDuplicates: true,
        });
      }

      await tx.player.update({
        where: { id: playerId },
        data: {
          realNameAlpha: parsedRealName.data,
        },
      });
      await tx.player.updateMany({
        where: {
          id: playerId,
          registrationStage: { in: ["tier1", "tier2_applied"] },
        },
        data: { registrationStage: "tier2_applied" },
      });

      return created;
      },
    });

    return NextResponse.json({ success: true, id: app.id });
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
    if (
      error &&
      typeof error === "object" &&
      (error as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "このプロモーションにはすでに申し込み済みです" },
        { status: 409 },
      );
    }
    console.error("[api/promo/submit]", error);
    return NextResponse.json({ error: "申込に失敗しました" }, { status: 500 });
  }
}
