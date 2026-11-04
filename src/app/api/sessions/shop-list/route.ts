import { NextRequest, NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { isRealIsoDate } from "@/lib/validations/date-range";
import { FALLBACK_TIMEZONE, addDays, zonedMidnightUtc } from "@/lib/time/zoned-date";

const PAGE_SIZE = 100;
const ALLOWED_STATUSES = ["active", "on_break", "completed", "force_closed", "voided"] as const;

// "YYYY-MM-DD" を店舗の国の暦日として解釈する（日本時間固定にしない）。
// 終了日はその日の店舗ローカル 23:59:59.999 まで含める。
function storeDayBoundary(value: string | null, endOfDay: boolean, timezone: string): Date | null {
  if (value === null) return null;
  if (!endOfDay) return new Date(zonedMidnightUtc(value, timezone));
  return new Date(zonedMidnightUtc(addDays(value, 1), timezone) - 1);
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
    // タイムゾーンはクライアントから受け取らず、ログイン中の店舗から決める。
    const room = await db.pokerRoom.findUnique({
      where: { id: user.scopeId },
      select: { country: { select: { timezone: true } } },
    });
    const roomTimezone = room?.country?.timezone ?? null;
    const timezone = roomTimezone || FALLBACK_TIMEZONE;
    const from = storeDayBoundary(fromParam, false, timezone);
    const to = storeDayBoundary(toParam, true, timezone);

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
      roomTimezone,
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
