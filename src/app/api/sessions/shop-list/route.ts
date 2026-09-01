import { NextRequest, NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";

const PAGE_SIZE = 100;
const ALLOWED_STATUSES = ["active", "on_break", "completed", "force_closed"] as const;

// "YYYY-MM-DD" を日本時間の境界として解釈する。画面側の絞り込みと同じ基準。
function jstDayBoundary(value: string | null, endOfDay: boolean): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+09:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireShopStaff();

    const params = request.nextUrl.searchParams;
    const statusParam = params.get("status");
    const status = ALLOWED_STATUSES.find((value) => value === statusParam);
    const from = jstDayBoundary(params.get("from"), false);
    const to = jstDayBoundary(params.get("to"), true);

    // 絞り込みは必ずサーバー側で行う。直近100件だけを取って画面側で
    // 絞ると、過去の期間を指定したときに0件になってしまう。
    const where = {
      roomId: user.scopeId,
      ...(status ? { status } : {}),
      ...(from || to
        ? { startedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
        : {}),
    };

    const [rows, total] = await Promise.all([
      db.session.findMany({
        where,
        include: {
          player: { select: { screenName: true, realNameAlpha: true } },
          currentTable: { select: { name: true } },
          events: {
            where: { eventType: "end_request" },
            select: { occurredAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        take: PAGE_SIZE,
      }),
      db.session.count({ where }),
    ]);

    return NextResponse.json({
      total,
      hasMore: total > rows.length,
      sessions: rows.map((s) => ({
        id: s.id, playerId: s.playerId,
        playerName: s.player.screenName,
        playerRealName: s.player.realNameAlpha,
        status: s.status,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt?.toISOString() ?? null,
        totalPlayMinutes: s.totalPlayMinutes,
        totalBreakMinutes: s.totalBreakMinutes,
        currentTableName: s.currentTable?.name ?? null,
        currentRateLabel: s.currentRateLabel,
        currentSeatNo: s.currentSeatNo,
        endRequestAt: s.events[0]?.occurredAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    return apiErrorResponse("api/sessions/shop-list", error);
  }
}
