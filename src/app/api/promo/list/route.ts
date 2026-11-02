import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { createPromoDocumentUrlMap } from "@/lib/promo/document-urls";
import { dashboardApiErrorStatus } from "@/lib/admin/dashboard-data";
import { MAX_PAGE_SIZE } from "@/lib/api/pagination";

const ADMIN_STATUSES = ["pending", "approved", "rejected"] as const;

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const deferredDocuments = request.nextUrl.searchParams.get("documents") === "deferred";
    // ステータスの絞り込みはサーバー側で行う。全件から最新100件だけを返して
    // クライアントで絞り込むと、承認済み/却下済みが100件を超えた時点で
    // 古い「承認待ち」がキューから消え、永久に承認できなくなる。
    const statusParam = request.nextUrl.searchParams.get("status");
    if (statusParam && !(ADMIN_STATUSES as readonly string[]).includes(statusParam)) {
      return NextResponse.json({ error: "status の値が不正です" }, { status: 400 });
    }
    const adminStatus = statusParam ? (statusParam as (typeof ADMIN_STATUSES)[number]) : null;
    const where = adminStatus ? { adminStatus } : undefined;
    const [total, rows, promotions] = await Promise.all([
      db.promoApplication.count({ where }),
      db.promoApplication.findMany({
        where,
        take: MAX_PAGE_SIZE,
        include: {
          player: { select: { screenName: true, realNameAlpha: true, email: true } },
          country: { select: { timezone: true } },
          promotion: {
            select: {
              title: true,
              targetAllRooms: true,
              targetRoomIds: true,
            },
          },
          shopApprovals: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      db.contentItem.findMany({
        where: { kind: "promo" },
        select: {
          id: true,
          title: true,
          summary: true,
          status: true,
          displayStart: true,
          displayEnd: true,
          targetAllRooms: true,
          targetRoomIds: true,
          createdAt: true,
          sortOrder: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      }),
    ]);

    const targetRoomIds = Array.from(
      new Set([
        ...rows.flatMap((row) => row.promotion?.targetRoomIds ?? []),
        ...promotions.flatMap((promotion) => promotion.targetRoomIds),
      ]),
    );
    const [targetRooms, documentUrls] = await Promise.all([
      targetRoomIds.length
        ? db.pokerRoom.findMany({
            where: { id: { in: targetRoomIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      deferredDocuments ? Promise.resolve(new Map<string, string>()) : createPromoDocumentUrlMap(
        rows.flatMap((row) => [row.passportImageKey, row.flightTicketImageKey]),
      ),
    ]);
    const targetRoomNames = new Map(targetRooms.map((room) => [room.id, room.name]));
    const venueLabel = (targetAllRooms: boolean, roomIds: string[]) =>
      targetAllRooms
        ? "全店舗"
        : roomIds
            .map((roomId) => targetRoomNames.get(roomId) ?? roomId)
            .join("、") || "会場未設定";

    const records = rows.map((r) => ({
      id: r.id,
      hasPassport: Boolean(r.passportImageKey),
      hasFlightTicket: Boolean(r.flightTicketImageKey),
      playerId: r.playerId,
      promotionId: r.promotionId,
      promotionTitle: r.promotion?.title ?? "従来の特典申込",
      promotionVenue: r.promotion
        ? venueLabel(r.promotion.targetAllRooms, r.promotion.targetRoomIds)
        : "会場未設定",
      countryId: r.countryId,
      // 訪問期間は訪問国の暦日。「利用中・利用予定・終了」の判定に使う。
      countryTimezone: r.country?.timezone ?? null,
      passportImageKey: r.passportImageKey,
      flightTicketImageKey: r.flightTicketImageKey,
      passportImageUrl:
        documentUrls.get(r.passportImageKey) ??
        (r.passportImageKey ? `/api/promo/document?applicationId=${encodeURIComponent(r.id)}&type=passport` : ""),
      flightTicketImageUrl:
        documentUrls.get(r.flightTicketImageKey) ??
        (r.flightTicketImageKey ? `/api/promo/document?applicationId=${encodeURIComponent(r.id)}&type=flight` : ""),
      visitStartDate: r.visitStartDate,
      visitEndDate: r.visitEndDate,
      adminStatus: r.adminStatus,
      adminReviewedAt: r.adminReviewedAt?.toISOString() ?? null,
      adminRejectReason: r.adminRejectReason,
      createdAt: r.createdAt.toISOString(),
      player: r.player,
      shopApprovals: r.shopApprovals.map((sa) => ({
        id: sa.id,
        roomId: sa.roomId,
        shopStatus: sa.shopStatus,
        rejectReason: sa.rejectReason,
        createdAt: sa.createdAt.toISOString(),
      })),
    }));

    const promotionRecords = promotions.map((promotion) => ({
      id: promotion.id,
      title: promotion.title,
      summary: promotion.summary,
      status: promotion.status,
      displayStart: promotion.displayStart?.toISOString() ?? null,
      displayEnd: promotion.displayEnd?.toISOString() ?? null,
      venue: venueLabel(promotion.targetAllRooms, promotion.targetRoomIds),
      createdAt: promotion.createdAt.toISOString(),
    }));

    return NextResponse.json({
      records,
      promotions: promotionRecords,
      total,
      // take で切られた分があるかどうか。UI側で「先頭N件のみ表示」を出すために返す。
      hasMore: total > records.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "特典申込一覧の取得に失敗しました" },
      { status: dashboardApiErrorStatus(error) },
    );
  }
}
