import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireRole } from "@/lib/auth/require-role";
import { hasAllKeyItems, hasCurrentKeyConsent, keyConsentItems, parseConsentKeys, recordTermsConsent } from "@/lib/terms/consent";
import { PROMO_CONSENT_KEY, PROMO_CONSENT_TEXT, TERMS_VERSION } from "@/lib/terms/banana-point";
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
import { PROMO_APPLICATION_ENDED, visitCountryToday } from "@/lib/promo/application-period";
import { addDays } from "@/lib/time/zoned-date";
import { MAX_VISIT_DAYS } from "@/lib/promo/visit-schedule";
import { uploadWithCleanup } from "@/lib/storage/upload-with-cleanup";
import { zPassportName, zIsoDate } from "@/lib/validations/common";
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
    const user = await requireRole("player", "admin");
    await enforceUploadRateLimit(
      { role: user.role, id: user.id },
      req,
    );

    const formData = await readMultipartFormData(req);
    assertImageUploadLimits(formData, 2);
    const isProxy = user.role === "admin";
    const targetPlayerId = formData.get("playerId");
    const playerId = isProxy && typeof targetPlayerId === "string" ? targetPlayerId.trim() : user.id;
    if (isProxy) {
      if (typeof targetPlayerId !== "string" || !playerId || playerId.length > 191) {
        return NextResponse.json({ error: "代理申請するプレイヤーを指定してください" }, { status: 400 });
      }
      if (formData.get("proxyConfirmed") !== "true") {
        return NextResponse.json({ error: "本人からの申請依頼と同意を確認してください" }, { status: 400 });
      }
      const player = await db.player.findFirst({ where: { id: playerId, status: "active" }, select: { id: true } });
      if (!player) return NextResponse.json({ error: "有効なプレイヤーが見つかりません" }, { status: 404 });
    }
    const realName = formData.get("realName") as string;
    const promotionId = formData.get("promotionId");
    const countryId = formData.get("countryId");
    let visitStartDate = formData.get("visitStartDate");
    let visitEndDate = formData.get("visitEndDate");
    const passportFile = formData.get("passport");
    const flightFile = formData.get("flight");
    const reuseApplicationId = formData.get("reuseApplicationId");
    // 訪問期間は訪問国の暦日。「今日」も訪問国のタイムゾーンで決める（日本時間・UTC ではない）。
    // 訪問国の取得は入力検証の後（書類の使い回しは元の申込を探す前）に1回だけ行う。
    let country: { id: string; timezone: string } | null | undefined;
    const loadVisitCountry = async () => {
      if (country === undefined) {
        country =
          typeof countryId === "string" && countryId.trim() && countryId.length <= 128
            ? await db.country.findFirst({
                where: { id: countryId, status: "active" },
                select: { id: true, timezone: true },
              })
            : null;
      }
      return country;
    };
    const visitToday = async () => visitCountryToday((await loadVisitCountry())?.timezone);

    // 同じ渡航（同じ訪問国・同じ期間）で別の特典に申し込む時は、提出済みの書類を使い回せる。
    // 使い回せるのは本人の、審査中か承認済みで、訪問期間がまだ終わっていない申込だけ。
    // 期間は元の申込のものをそのまま使う（書類と期間の組み合わせを変えさせない）。
    const reuseSource =
      typeof reuseApplicationId === "string" && reuseApplicationId.trim() && reuseApplicationId.length <= 128
        ? await db.promoApplication.findFirst({
            where: {
              id: reuseApplicationId.trim(),
              playerId,
              countryId: typeof countryId === "string" ? countryId : "",
              adminStatus: { in: ["pending", "approved"] },
              visitEndDate: { gte: await visitToday() },
            },
            select: { passportImageKey: true, flightTicketImageKey: true, visitStartDate: true, visitEndDate: true },
          })
        : null;
    if (reuseApplicationId && !reuseSource) {
      return NextResponse.json(
        { error: "提出済みの書類を利用できません。パスポートと航空券の画像を提出してください" },
        { status: 400 },
      );
    }
    if (reuseSource) {
      visitStartDate = reuseSource.visitStartDate;
      visitEndDate = reuseSource.visitEndDate;
    }

    const parsedRealName = zPassportName.safeParse(realName);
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
    const todayString = await visitToday();
    // 書類を使い回す時は、元の申込の期間（渡航中で開始日が過去のこともある）をそのまま使う。
    // 管理者の代理申請は、すでに始まった代行稼働を対象に含められるよう過去の開始日も受け付ける
    // （訪問国の今日から最大 MAX_VISIT_DAYS 日前まで）。
    if (!reuseSource && !isProxy && visitStartDate < todayString) {
      return NextResponse.json(
        { error: "訪問予定日は今日以降を指定してください" },
        { status: 400 },
      );
    }
    if (!reuseSource && isProxy && visitStartDate < addDays(todayString, -MAX_VISIT_DAYS)) {
      return NextResponse.json(
        { error: `代理申請の訪問開始日は${MAX_VISIT_DAYS}日前以降を指定してください` },
        { status: 400 },
      );
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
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
      select: { id: true, title: true, summary: true, targetAllRooms: true, targetRoomIds: true, requiresPassport: true, requiresFlightTicket: true },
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

    // 訪問期間が終わった承認済みの申込は再申込を妨げない（作成時に "ended" へ移す）。
    const existing = await db.promoApplication.findFirst({
      where: {
        playerId,
        promotionId,
        OR: [
          { adminStatus: "pending" },
          { adminStatus: "approved", visitEndDate: { gte: todayString } },
        ],
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "この会員限定特典にはすでに申し込み済みです" },
        { status: 409 },
      );
    }

    // 利用規約への同意。現行版の重要事項にまだ同意していない会員は6項目すべて、
    // 同意済みの会員は規約と本特典の提供条件への同意1項目が必要。
    const consentKeys = parseConsentKeys(formData.get("consents"));
    const needsKeyConsent = !isProxy && !(await hasCurrentKeyConsent(playerId));
    const consentOk = needsKeyConsent
      ? hasAllKeyItems(consentKeys)
      : consentKeys.includes(PROMO_CONSENT_KEY) || hasAllKeyItems(consentKeys);
    if (!isProxy && !consentOk) {
      return NextResponse.json(
        {
          error: needsKeyConsent
            ? "利用規約の重要事項をすべて確認し、同意してください"
            : "利用規約と本特典の提供条件を確認し、同意してください",
        },
        { status: 400 },
      );
    }

    const uid = nanoid(12);
    const uploadedKeys: string[] = [];
    const documentInputs = [
      { label: "パスポート", suffix: "passport", file: passportFile, sourceKey: reuseSource?.passportImageKey, required: promotion.requiresPassport !== false },
      { label: "航空券", suffix: "flight", file: flightFile, sourceKey: reuseSource?.flightTicketImageKey, required: promotion.requiresFlightTicket !== false },
    ];
    for (const document of documentInputs) {
      const present = reuseSource ? Boolean(document.sourceKey) : document.file instanceof File && document.file.size > 0;
      if (document.required && !present) {
        return NextResponse.json({ error: `${document.label}の画像は必須です` }, { status: 400 });
      }
    }
    const keys: string[] = [];
    try {
      for (const document of documentInputs) {
        const file = !reuseSource && document.file instanceof File && document.file.size > 0 ? document.file : null;
        if (!file && !document.sourceKey) { keys.push(""); continue; }
        const image = file ? await normalizeImageFile(file) : null;
        const extension = image?.extension ?? /\.([a-z0-9]+)$/i.exec(document.sourceKey!)?.[1] ?? "jpg";
        const key = `promo/${playerId}/${uid}-${document.suffix}.${extension}`;
        const storage = getSupabaseAdmin().storage.from(KYC_BUCKET);
        const { error } = await uploadWithCleanup(key, () => image
          ? storage.upload(key, image.buffer, { contentType: image.contentType })
          : storage.copy(document.sourceKey!, key));
        if (error) {
          if (uploadedKeys.length > 0) await removeStorageObjects(uploadedKeys);
          return NextResponse.json({ error: isSupabaseTimeoutError(error) ? SUPABASE_TIMEOUT_USER_MESSAGE : `${document.label}アップロードに失敗しました` }, { status: isSupabaseTimeoutError(error) ? 504 : 500 });
        }
        uploadedKeys.push(key); keys.push(key);
      }
    } catch (error) {
      if (uploadedKeys.length > 0) await removeStorageObjects(uploadedKeys);
      throw error;
    }
    const [passportKey, flightKey] = keys;

    const applicationId = nanoid();
    const app = await persistUploadedImages({
      kind: "promo",
      playerId,
      imageKeys: uploadedKeys,
      findSaved: (tx) => tx.promoApplication.findFirst({ where: { id: applicationId, playerId } }),
      write: async (tx) => {
      // 一意制約（pending/approved は1件まで）に当たらないよう、期間の終わった
      // 承認済み申込を同じトランザクションで "ended" に移してから作る。
      await tx.promoApplication.updateMany({
        where: {
          playerId,
          promotionId,
          adminStatus: "approved",
          visitEndDate: { lt: todayString },
        },
        data: { adminStatus: PROMO_APPLICATION_ENDED },
      });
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
      const targetPromotion = await tx.contentItem.findUnique({
        where: { id: promotionId },
        select: { targetAllRooms: true, targetRoomIds: true },
      });
      // 指定店舗でも「active かつ申込国」で必ず再絞り込みする。
      // アーカイブ済み・別国の店舗に pending 行を作らない。
      const targetRooms = await tx.pokerRoom.findMany({
        where: {
          status: "active",
          countryId,
          ...(targetPromotion?.targetAllRooms
            ? {}
            : { id: { in: targetPromotion?.targetRoomIds ?? [] } }),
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

      if (isProxy) {
        await tx.termsConsent.create({ data: {
          playerId,
          termsVersion: TERMS_VERSION,
          context: "admin_proxy",
          agreedItems: [{ key: "admin_proxy_request", text: "管理者が本人からの申請依頼と規約・特典条件への同意を確認" }],
          promotionId,
          promoApplicationId: created.id,
          conditionsSnapshot: `代理申請 管理者ID：${user.id}\n特典：${promotion.title}`,
        } });
      }

      return created;
      },
    });

    if (!isProxy) await recordTermsConsent({
      playerId,
      context: needsKeyConsent ? "promo_application_key" : "promo_application",
      items: needsKeyConsent
        ? [...keyConsentItems(), { key: PROMO_CONSENT_KEY, text: PROMO_CONSENT_TEXT }]
        : [{ key: PROMO_CONSENT_KEY, text: PROMO_CONSENT_TEXT }],
      promotionId: promotion.id,
      promoApplicationId: app.id,
      conditionsSnapshot: [`特典：${promotion.title}`, promotion.summary ? `概要：${promotion.summary}` : null]
        .filter(Boolean)
        .join("\n"),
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
