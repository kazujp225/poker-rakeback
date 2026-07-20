import { NextRequest, NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";
import { nanoid } from "nanoid";
import { zAlphaUpper } from "@/lib/validations/common";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function fileExt(file: File): string {
  const parts = file.name.split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "jpg";
}

export async function POST(req: NextRequest) {
  try {
    const user = await requirePlayer();
    const playerId = user.id;

    const formData = await req.formData();
    const realName = formData.get("realName") as string;
    const promotionId = formData.get("promotionId") as string;
    const countryId = formData.get("countryId") as string;
    const visitStartDate = formData.get("visitStartDate") as string;
    const visitEndDate = formData.get("visitEndDate") as string;
    const passportFile = formData.get("passport") as File | null;
    const flightFile = formData.get("flight") as File | null;

    const parsedRealName = zAlphaUpper.safeParse(realName);
    if (!parsedRealName.success) {
      return NextResponse.json(
        { error: parsedRealName.error.issues[0]?.message ?? "本名を確認してください" },
        { status: 400 },
      );
    }

    if (!promotionId || !countryId || !visitStartDate || !visitEndDate) {
      return NextResponse.json({ error: "必須項目が不足しています" }, { status: 400 });
    }
    const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!isoDatePattern.test(visitStartDate) || !isoDatePattern.test(visitEndDate)) {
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
    if (!passportFile || !flightFile) {
      return NextResponse.json({ error: "パスポートとフライトチケットの画像は必須です" }, { status: 400 });
    }

    for (const [label, file] of [["パスポート", passportFile], ["フライトチケット", flightFile]] as const) {
      if (!ALLOWED_TYPES.has(file.type)) {
        return NextResponse.json({ error: `${label}: JPEG/PNG/WebPのみ対応` }, { status: 400 });
      }
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ error: `${label}: 10MB以下にしてください` }, { status: 400 });
      }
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
        { error: "このプロモーションは現在申し込めません" },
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
          { error: "訪問予定国はこのプロモーションの対象会場から選択してください" },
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
        { error: "このプロモーションにはすでに申し込み済みです" },
        { status: 409 },
      );
    }

    const uid = nanoid(12);
    const supabase = getSupabaseAdmin();

    // Upload passport
    const passportKey = `promo/${playerId}/${uid}-passport.${fileExt(passportFile)}`;
    const { error: pErr } = await supabase.storage
      .from(KYC_BUCKET)
      .upload(passportKey, Buffer.from(await passportFile.arrayBuffer()), {
        contentType: passportFile.type,
      });
    if (pErr) {
      return NextResponse.json({ error: `パスポートアップロード失敗: ${pErr.message}` }, { status: 500 });
    }

    // Upload flight ticket
    const flightKey = `promo/${playerId}/${uid}-flight.${fileExt(flightFile)}`;
    const { error: fErr } = await supabase.storage
      .from(KYC_BUCKET)
      .upload(flightKey, Buffer.from(await flightFile.arrayBuffer()), {
        contentType: flightFile.type,
      });
    if (fErr) {
      return NextResponse.json({ error: `フライトチケットアップロード失敗: ${fErr.message}` }, { status: 500 });
    }

    const app = await db.$transaction(async (tx) => {
      const created = await tx.promoApplication.create({
        data: {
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

      await tx.player.update({
        where: { id: playerId },
        data: {
          realNameAlpha: parsedRealName.data,
          registrationStage: "tier2_applied",
        },
      });

      return created;
    });

    return NextResponse.json({ success: true, id: app.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "申込に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
