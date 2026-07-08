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

    if (!countryId || !visitStartDate || !visitEndDate) {
      return NextResponse.json({ error: "必須項目が不足しています" }, { status: 400 });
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
