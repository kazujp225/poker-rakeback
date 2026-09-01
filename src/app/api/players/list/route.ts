import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { calculateAvailableBalance } from "@/lib/points/balance-calculation";
import { dashboardApiErrorStatus } from "@/lib/admin/dashboard-data";
import { cursorArgs, parsePageParams, slicePage } from "@/lib/api/pagination";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const now = new Date();
    const { take, cursor } = parsePageParams(request);
    // 検索はサーバー側で行う。1ページ目(既定50件)だけをクライアントで絞り込むと、
    // 51人目以降のプレイヤーが検索しても永久にヒットしない（静かな欠落）。
    const keyword = (request.nextUrl.searchParams.get("q") ?? "").trim();
    const where = keyword
      ? {
          OR: [
            { screenName: { contains: keyword, mode: "insensitive" as const } },
            { realNameAlpha: { contains: keyword, mode: "insensitive" as const } },
            { email: { contains: keyword, mode: "insensitive" as const } },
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
        status: true,
        registrationStage: true,
        lastActiveAt: true,
        createdAt: true,
        playerCards: {
          select: { room: { select: { name: true } } },
        },
        sessions: {
          select: {
            startedAt: true,
            endedAt: true,
            totalPlayMinutes: true,
            room: { select: { name: true } },
          },
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          take: 200,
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

    return NextResponse.json({
      total,
      nextCursor,
      items: items.map((p) => ({
        id: p.id,
        email: p.email,
        realNameAlpha: p.realNameAlpha,
        screenName: p.screenName,
        status: p.status,
        registrationStage: p.registrationStage,
        usedStores: [
          ...new Set([
            ...p.playerCards.map((card) => card.room.name),
            ...p.sessions.map((session) => session.room.name),
          ]),
        ],
        balance: calculateAvailableBalance(p.ledger, now),
        exchangeHistoryCount:
          p._count.exchangeRequests + p._count.pointPurchases,
        promoHistoryCount: p._count.promoApplications,
        cumulativePlayMinutes: p.sessions.reduce(
          (total, session) => total + (session.totalPlayMinutes ?? 0),
          0,
        ),
        lastActiveAt:
          p.lastActiveAt?.toISOString() ??
          p.sessions
            .map((session) => session.endedAt ?? session.startedAt)
            .sort((a, b) => b.getTime() - a.getTime())[0]
            ?.toISOString() ??
          null,
        createdAt: p.createdAt.toISOString(),
      })),
      // 後方互換: 既存クライアントは players を参照する。
      players: items.map((p) => ({
        id: p.id,
        email: p.email,
        realNameAlpha: p.realNameAlpha,
        screenName: p.screenName,
        status: p.status,
        registrationStage: p.registrationStage,
        usedStores: [
          ...new Set([
            ...p.playerCards.map((card) => card.room.name),
            ...p.sessions.map((session) => session.room.name),
          ]),
        ],
        balance: calculateAvailableBalance(p.ledger, now),
        exchangeHistoryCount:
          p._count.exchangeRequests + p._count.pointPurchases,
        promoHistoryCount: p._count.promoApplications,
        cumulativePlayMinutes: p.sessions.reduce(
          (total, session) => total + (session.totalPlayMinutes ?? 0),
          0,
        ),
        lastActiveAt:
          p.lastActiveAt?.toISOString() ??
          p.sessions
            .map((session) => session.endedAt ?? session.startedAt)
            .sort((a, b) => b.getTime() - a.getTime())[0]
            ?.toISOString() ??
          null,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: "プレイヤー一覧の取得に失敗しました" },
      { status: dashboardApiErrorStatus(error) },
    );
  }
}
