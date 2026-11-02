import { NextRequest, NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { toDateOnlyString } from "@/lib/time/zoned-date";

export async function GET(req: NextRequest) {
  try {
    const user = await requireShopStaff();
    const id = req.nextUrl.searchParams.get("id");
    if (!id?.trim() || req.nextUrl.searchParams.getAll("id").length !== 1) {
      return NextResponse.json({ error: "セッションIDを指定してください" }, {
        status: 400, headers: { "Cache-Control": "private, no-store" },
      });
    }

    const session = await db.session.findFirst({
      where: { id, roomId: user.scopeId },
      include: {
        player: {
          select: {
            id: true,
            screenName: true,
            realNameAlpha: true,
            email: true,
            phone: true,
            dateOfBirth: true,
            registrationStage: true,
            status: true,
          },
        },
        room: { select: { name: true, country: { select: { timezone: true } } } },
        currentTable: { select: { name: true } },
        events: {
          orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (!session || session.roomId !== user.scopeId) {
      return NextResponse.json({ error: "セッションが見つかりません" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    }

    const tableIds = [
      ...new Set(
        session.events
          .map((event) => event.tableId)
          .filter((tableId): tableId is string => Boolean(tableId)),
      ),
    ];
    const eventTables = tableIds.length
      ? await db.pokerTable.findMany({
          where: { id: { in: tableIds }, roomId: user.scopeId },
          select: { id: true, name: true },
        })
      : [];
    const tableNames = new Map(eventTables.map((table) => [table.id, table.name]));

    let livePlayMs = 0;
    let liveBreakMs = 0;
    let playStartedAt: Date | null = null;
    let breakStartedAt: Date | null = null;
    const calculationEnd = session.endedAt ?? new Date();

    for (const event of session.events) {
      const occurredAt = event.occurredAt;
      if (event.eventType === "start" || event.eventType === "resume") {
        if (breakStartedAt) {
          liveBreakMs += Math.max(0, occurredAt.getTime() - breakStartedAt.getTime());
          breakStartedAt = null;
        }
        playStartedAt = occurredAt;
      } else if (event.eventType === "break") {
        if (playStartedAt) {
          livePlayMs += Math.max(0, occurredAt.getTime() - playStartedAt.getTime());
          playStartedAt = null;
        }
        breakStartedAt = occurredAt;
      } else if (event.eventType === "end" || event.eventType === "force_end") {
        if (playStartedAt) {
          livePlayMs += Math.max(0, occurredAt.getTime() - playStartedAt.getTime());
          playStartedAt = null;
        }
        if (breakStartedAt) {
          liveBreakMs += Math.max(0, occurredAt.getTime() - breakStartedAt.getTime());
          breakStartedAt = null;
        }
      }
    }
    if (playStartedAt) {
      livePlayMs += Math.max(0, calculationEnd.getTime() - playStartedAt.getTime());
    }
    if (breakStartedAt) {
      liveBreakMs += Math.max(0, calculationEnd.getTime() - breakStartedAt.getTime());
    }

    const isActive = session.status === "active" || session.status === "on_break";
    const calculatedPlayMinutes = Math.floor(livePlayMs / 60_000);
    const calculatedBreakMinutes = Math.floor(liveBreakMs / 60_000);

    // このセッションに紐づくポイント付与
    const sessionLedger = await db.pointLedgerEntry.findMany({
      where: { relatedSessionId: session.id },
      orderBy: { createdAt: "desc" },
    });

    // プレイヤーの過去のポイント付与履歴
    // 他店舗由来の付与履歴（金額・note）を店舗へ返さない。
    const playerPointHistory = await db.pointLedgerEntry.findMany({
      where: {
        playerId: session.playerId,
        entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
        OR: [
          { relatedSession: { is: { roomId: user.scopeId } } },
          { sourceRoomId: user.scopeId },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    return NextResponse.json({
      session: {
        id: session.id,
        playerId: session.playerId,
        player: {
          ...session.player,
          dateOfBirth: toDateOnlyString(session.player.dateOfBirth),
        },
        roomName: session.room.name,
        // 画面は日時を店舗の国の時刻で表示する。
        roomTimezone: session.room.country?.timezone ?? null,
        status: session.status,
        startedAt: session.startedAt.toISOString(),
        endedAt: session.endedAt?.toISOString() ?? null,
        totalPlayMinutes: isActive
          ? calculatedPlayMinutes
          : (session.totalPlayMinutes ?? calculatedPlayMinutes),
        totalBreakMinutes: isActive
          ? calculatedBreakMinutes
          : (session.totalBreakMinutes ?? calculatedBreakMinutes),
        currentTableName: session.currentTable?.name ?? null,
        currentRateLabel: session.currentRateLabel,
        currentRateAmountMinor: session.currentRateAmountMinor,
        currentCurrencyCode: session.currentCurrencyCode,
        currentSeatNo: session.currentSeatNo,
        endedByActorType: session.endedByActorType,
        updatedAt: session.updatedAt.toISOString(),
      },
      events: session.events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        occurredAt: e.occurredAt.toISOString(),
        tableName: e.tableId ? (tableNames.get(e.tableId) ?? null) : null,
        rateLabel: e.rateLabel,
        rateAmountMinor: e.rateAmountMinor,
        currencyCode: e.currencyCode,
        seatNo: e.seatNo,
        performedByActorType: e.performedByActorType,
        editedAt: e.editedAt?.toISOString() ?? null,
        note: e.note,
      })),
      sessionLedger: sessionLedger.map((l) => ({
        id: l.id,
        entryType: l.entryType,
        pointsDelta: l.pointsDelta,
        status: l.status,
        note: l.note,
        createdAt: l.createdAt.toISOString(),
      })),
      playerPointHistory: playerPointHistory.map((l) => ({
        id: l.id,
        entryType: l.entryType,
        pointsDelta: l.pointsDelta,
        status: l.status,
        note: l.note,
        createdAt: l.createdAt.toISOString(),
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse("api/sessions/shop-detail", error);
  }
}
