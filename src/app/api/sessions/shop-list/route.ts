import { NextRequest, NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { isRealIsoDate } from "@/lib/validations/date-range";

const PAGE_SIZE = 100;
const ALLOWED_STATUSES = ["active", "on_break", "completed", "force_closed"] as const;

// "YYYY-MM-DD" を日本時間の境界として解釈する。画面側の絞り込みと同じ基準。
function jstDayBoundary(value: string | null, endOfDay: boolean): Date | null {
  if (value === null) return null;
  return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+09:00`);
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireShopStaff();

    const params = request.nextUrl.searchParams;
    const statusParam = params.get("status");
    const status = ALLOWED_STATUSES.find((value) => value === statusParam);
    const fromParam = params.get("from");
    const toParam = params.get("to");
    if (
      ["status", "from", "to"].some(key => params.getAll(key).length > 1) ||
      (statusParam !== null && !status) ||
      (fromParam !== null && !isRealIsoDate(fromParam)) ||
      (toParam !== null && !isRealIsoDate(toParam)) ||
      (fromParam !== null && toParam !== null && fromParam > toParam)
    ) {
      return NextResponse.json({ error: "絞り込み条件が正しくありません。日付とステータスを確認してください" }, {
        status: 400, headers: { "Cache-Control": "private, no-store" },
      });
    }
    const from = jstDayBoundary(fromParam, false);
    const to = jstDayBoundary(toParam, true);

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
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse("api/sessions/shop-list", error);
  }
}
