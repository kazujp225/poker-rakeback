import { NextRequest, NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";

export const dynamic = "force-dynamic";
const favoriteInput = z.object({ promotionId: z.string().trim().min(1).max(191) });

function todayRange() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return { startOfToday, endOfToday };
}

export async function GET() {
  try {
    const user = await requirePlayer();
    const [favoriteRows, applications] = await Promise.all([
      db.favoritePromotion.findMany({
        where: { playerId: user.id },
        include: { promotion: true },
        orderBy: { createdAt: "desc" },
      }),
      db.promoApplication.findMany({
        where: {
          playerId: user.id,
          promotionId: { not: null },
          adminStatus: { in: ["pending", "approved"] },
        },
        select: { promotionId: true },
      }),
    ]);

    const appliedPromotionIds = new Set(
      applications.flatMap((application) => application.promotionId ? [application.promotionId] : []),
    );
    const eligibleFavorites = favoriteRows.filter(
      (favorite) =>
        favorite.promotion.kind === "promo" &&
        !appliedPromotionIds.has(favorite.promotionId),
    );
    const { startOfToday, endOfToday } = todayRange();
    const visibleFavorites = new Set(eligibleFavorites.filter(({ promotion }) =>
      promotion.status === "active" &&
      (!promotion.displayStart || promotion.displayStart <= endOfToday) &&
      (!promotion.displayEnd || promotion.displayEnd >= startOfToday),
    ).map(({ promotionId }) => promotionId));
    const roomIds = Array.from(
      new Set(eligibleFavorites.filter(favorite => visibleFavorites.has(favorite.promotionId)).flatMap((favorite) => favorite.promotion.targetRoomIds)),
    );
    const rooms = roomIds.length
      ? await db.pokerRoom.findMany({
          where: { id: { in: roomIds }, status: "active" },
          select: { id: true, name: true, country: { select: { name: true } } },
        })
      : [];
    const roomNames = new Map(
      rooms.map((room) => [room.id, `${room.name}（${room.country.name}）`]),
    );

    return NextResponse.json({
      promotionIds: eligibleFavorites.map((favorite) => favorite.promotionId),
      appliedPromotionIds: Array.from(appliedPromotionIds),
      favorites: eligibleFavorites.map((favorite) => visibleFavorites.has(favorite.promotionId) ? ({
        promotionId: favorite.promotionId,
        title: favorite.promotion.title,
        summary: favorite.promotion.summary,
        imageUrl: favorite.promotion.imageUrl,
        status: favorite.promotion.status,
        venue: favorite.promotion.targetAllRooms
          ? "全店舗"
          : favorite.promotion.targetRoomIds
              .map((roomId) => roomNames.get(roomId) ?? roomId)
              .join("、") || "会場未設定",
      }) : ({
        promotionId: favorite.promotionId,
        title: "現在公開されていない特典",
        summary: null,
        imageUrl: null,
        status: "archived",
        venue: "非公開",
      })),
    }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse("api/player/favorite-promotions.GET", error, "お気に入りを取得できませんでした");
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePlayer();
    const parsed = favoriteInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "特典を正しく指定してください" }, { status: 400 });
    }
    const { promotionId } = parsed.data;

    const { startOfToday, endOfToday } = todayRange();
    const promotion = await db.contentItem.findFirst({
      where: {
        id: promotionId,
        kind: "promo",
        status: "active",
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: endOfToday } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: startOfToday } }] },
        ],
      },
      select: { id: true },
    });
    if (!promotion) {
      return NextResponse.json({ error: "この会員限定特典はお気に入り登録できません" }, { status: 404 });
    }

    const application = await db.promoApplication.findFirst({
      where: {
        playerId: user.id,
        promotionId,
        adminStatus: { in: ["pending", "approved"] },
      },
      select: { id: true },
    });
    if (application) {
      return NextResponse.json({ error: "申込済みの会員限定特典はお気に入り登録できません" }, { status: 409 });
    }

    await db.favoritePromotion.upsert({
      where: { playerId_promotionId: { playerId: user.id, promotionId } },
      create: { playerId: user.id, promotionId },
      update: {},
    });
    return NextResponse.json({ favorited: true });
  } catch (error) {
    return apiErrorResponse("api/player/favorite-promotions.POST", error, "お気に入り登録に失敗しました");
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await requirePlayer();
    const parsed = favoriteInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "特典を正しく指定してください" }, { status: 400 });
    }
    const { promotionId } = parsed.data;

    await db.favoritePromotion.deleteMany({
      where: { playerId: user.id, promotionId },
    });
    return NextResponse.json({ favorited: false });
  } catch (error) {
    return apiErrorResponse("api/player/favorite-promotions.DELETE", error, "お気に入り解除に失敗しました");
  }
}
