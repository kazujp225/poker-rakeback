import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    const applicationId = req.nextUrl.searchParams.get("applicationId");
    const type = req.nextUrl.searchParams.get("type");

    if (!applicationId || (type !== "passport" && type !== "flight")) {
      return NextResponse.json({ error: "リクエストが不正です" }, { status: 400 });
    }

    const application = await db.promoApplication.findUnique({
      where: { id: applicationId },
      select: {
        adminStatus: true,
        countryId: true,
        passportImageKey: true,
        flightTicketImageKey: true,
        promotion: {
          select: { targetAllRooms: true, targetRoomIds: true },
        },
      },
    });
    if (!application) {
      return NextResponse.json({ error: "申込が見つかりません" }, { status: 404 });
    }

    let allowed = user.role === "admin";
    if (user.role === "shop_staff" && user.scopeId && application.adminStatus === "approved") {
      if (application.promotion) {
        if (
          !application.promotion.targetAllRooms &&
          application.promotion.targetRoomIds.length === 0
        ) {
          const room = await db.pokerRoom.findUnique({
            where: { id: user.scopeId },
            select: { countryId: true },
          });
          allowed = room?.countryId === application.countryId;
        } else {
          allowed =
            application.promotion.targetAllRooms ||
            application.promotion.targetRoomIds.includes(user.scopeId);
        }
      } else {
        const room = await db.pokerRoom.findUnique({
          where: { id: user.scopeId },
          select: { countryId: true },
        });
        allowed = room?.countryId === application.countryId;
      }
    }
    if (!allowed) {
      return NextResponse.json({ error: "この書類を閲覧する権限がありません" }, { status: 403 });
    }

    const key = type === "passport"
      ? application.passportImageKey
      : application.flightTicketImageKey;
    const { data, error } = await getSupabaseAdmin()
      .storage
      .from(KYC_BUCKET)
      .createSignedUrl(key, 300);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: error?.message ?? "書類画像の取得に失敗しました" },
        { status: 500 },
      );
    }

    return NextResponse.redirect(data.signedUrl, {
      status: 307,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const status = error instanceof Error && error.name === "AuthError" ? 403 : 500;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "書類画像の取得に失敗しました" },
      { status },
    );
  }
}
