import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { calculateAvailableBalance } from "@/lib/points/balance-calculation";
import { dashboardApiErrorStatus } from "@/lib/admin/dashboard-data";
import { cursorArgs, parsePageParams, slicePage } from "@/lib/api/pagination";
import { escapeLikePattern, hasControlChars } from "@/lib/search-term";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const now = new Date();
    const { take, cursor } = parsePageParams(request);
    // 検索はサーバー側で行う。1ページ目(既定50件)だけをクライアントで絞り込むと、
    // 51人目以降のプレイヤーが検索しても永久にヒットしない（静かな欠落）。
    const keyword = (request.nextUrl.searchParams.get("q") ?? "").trim();
    if (hasControlChars(keyword)) {
      return NextResponse.json({ error: "検索語に使用できない文字が含まれています" }, { status: 400 });
    }
    const pattern = escapeLikePattern(keyword);
    const where = keyword
      ? {
          OR: [
            { screenName: { contains: pattern, mode: "insensitive" as const } },
            { realNameAlpha: { contains: pattern, mode: "insensitive" as const } },
            { email: { contains: pattern, mode: "insensitive" as const } },
          ],
        }
      : undefined;
    // 全件取得はデータ量に比例して応答とメモリが増える。
    // 累計稼働は groupBy、残高は表示中の行だけ計算する。
    const [total, rows] = await Promise.all([
      db.player.count({ where }),
      db.player.findMany({
      where,
      take: take + 1,
      ...cursorArgs(cursor),
      select: {
        id: true,
        email: true,
        realNameAlpha: true,
        screenName: true,
        accountType: true,
        status: true,
        registrationStage: true,
        lastActiveAt: true,
        createdAt: true,
        playerCards: {
          select: { room: { select: { name: true } } },
        },
        ledger: {
          where: {
            status: { in: ["approved", "applied"] },
            effectiveAt: { lte: now },
          },
          orderBy: [
            { effectiveAt: "asc" },
            { createdAt: "asc" },
            { id: "asc" },
          ],
          select: {
            id: true,
            entryType: true,
            pointsDelta: true,
            effectiveAt: true,
            expiresAt: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            exchangeRequests: true,
            pointPurchases: true,
            promoApplications: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ]);
    const { items, nextCursor } = slicePage(rows, take);
    // 表示中のプレイヤーだけ全履歴を店舗単位で集計する。
    // 履歴件数で切ると、累計時間と過去に利用した店舗が欠落する。
    const sessionGroups = items.length > 0
      ? await db.session.groupBy({
          by: ["playerId", "roomId"],
          where: { playerId: { in: items.map((player) => player.id) } },
          _sum: { totalPlayMinutes: true },
          _max: { startedAt: true, endedAt: true },
          orderBy: [{ _max: { startedAt: "desc" } }, { roomId: "asc" }],
        })
      : [];
    const rooms = sessionGroups.length > 0
      ? await db.pokerRoom.findMany({
          where: { id: { in: [...new Set(sessionGroups.map((group) => group.roomId))] } },
          select: { id: true, name: true },
        })
      : [];
    const roomNames = new Map(rooms.map((room) => [room.id, room.name]));
    const sessionSummaries = new Map<string, {
      cumulativePlayMinutes: number;
      usedStores: string[];
      lastActiveAt: Date | null;
    }>();
    for (const group of sessionGroups) {
      const summary = sessionSummaries.get(group.playerId) ?? {
        cumulativePlayMinutes: 0,
        usedStores: [],
        lastActiveAt: null,
      };
      summary.cumulativePlayMinutes += group._sum.totalPlayMinutes ?? 0;
      const roomName = roomNames.get(group.roomId);
      if (roomName !== undefined) summary.usedStores.push(roomName);
      for (const date of [group._max.startedAt, group._max.endedAt]) {
        if (date && (!summary.lastActiveAt || date > summary.lastActiveAt)) {
          summary.lastActiveAt = date;
        }
      }
      sessionSummaries.set(group.playerId, summary);
    }
    const players = items.map((p) => {
      const summary = sessionSummaries.get(p.id);
      return {
        id: p.id,
        email: p.email,
        realNameAlpha: p.realNameAlpha,
        screenName: p.screenName,
        accountType: p.accountType,
        status: p.status,
        registrationStage: p.registrationStage,
        usedStores: [
          ...new Set([
            ...p.playerCards.map((card) => card.room.name),
            ...(summary?.usedStores ?? []),
          ]),
        ],
        balance: calculateAvailableBalance(p.ledger, now),
        exchangeHistoryCount:
          p._count.exchangeRequests + p._count.pointPurchases,
        promoHistoryCount: p._count.promoApplications,
        cumulativePlayMinutes: summary?.cumulativePlayMinutes ?? 0,
        lastActiveAt:
          p.lastActiveAt?.toISOString() ??
          summary?.lastActiveAt?.toISOString() ??
          null,
        createdAt: p.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      total,
      nextCursor,
      items: players,
      // 後方互換: 既存クライアントは players を参照する（同じ配列を再利用し二重計算しない）。
      players,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "プレイヤー一覧の取得に失敗しました" },
      { status: dashboardApiErrorStatus(error) },
    );
  }
}
