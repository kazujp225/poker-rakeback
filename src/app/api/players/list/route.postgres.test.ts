import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

const requireAdminMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: requireAdminMock }));

import { db, disconnectDatabase } from "@/lib/db";
import { GET } from "./route";

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL;
const fixtureKey = `players-list-${randomUUID()}`;
const playerIds = ["main", "second", "empty", "outside"].map((name) => `${fixtureKey}-${name}`);
const roomIds = ["recent", "old", "card", "other"].map((name) => `${fixtureKey}-${name}`);
const activeAt = new Date("2026-01-01T00:00:00.000Z");
const recordedLastActiveAt = new Date("2025-12-01T00:00:00.000Z");
let databaseVerified = false;

function request(params: Record<string, string> = {}) {
  return new NextRequest(`http://localhost/api/players/list?${new URLSearchParams({ q: fixtureKey, ...params })}`);
}

describe.skipIf(!databaseUrl)("プレイヤー一覧の実PostgreSQL履歴集計", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    if (
      url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" ||
      !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)
    ) throw new Error("Dedicated local backend database required");
    vi.stubEnv("DATABASE_URL", databaseUrl!);
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`
      SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port
    `;
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 });
    databaseVerified = true;

    const country = await db.country.upsert({
      where: { code: "PH" }, update: {},
      create: { code: "PH", name: "QA Philippines", timezone: "Asia/Manila", currencyCode: "PHP" },
    });
    await db.pokerRoom.createMany({
      data: roomIds.map((id, index) => ({ id, countryId: country.id, name: `QA list room ${index}`, status: index === 1 ? "archived" : "active" })),
    });
    await db.player.createMany({
      data: playerIds.map((id, index) => ({
        id, email: `${id}@example.invalid`, passwordHash: "not-used-by-auth-mock",
        screenName: index === 3 ? "Unrelated player" : id,
        realNameAlpha: "QA PLAYER", createdAt: new Date(`2026-01-0${4 - index}T00:00:00.000Z`),
        lastActiveAt: index === 1 ? recordedLastActiveAt : null,
      })),
    });
    await db.session.createMany({
      data: [
        ...Array.from({ length: 200 }, (_, index) => {
          const startedAt = new Date(Date.UTC(2025, 0, 1 + index));
          return { playerId: playerIds[0], roomId: roomIds[0], status: "completed", startedAt, endedAt: new Date(startedAt.getTime() + 60 * 60_000), totalPlayMinutes: 60 };
        }),
        { playerId: playerIds[0], roomId: roomIds[1], status: "completed", startedAt: new Date("2024-01-01T00:00:00.000Z"), endedAt: new Date("2024-01-01T02:00:00.000Z"), totalPlayMinutes: 120 },
        { playerId: playerIds[0], roomId: roomIds[0], status: "active", startedAt: activeAt, endedAt: null, totalPlayMinutes: null },
        { playerId: playerIds[1], roomId: roomIds[3], status: "completed", startedAt: activeAt, endedAt: new Date(activeAt.getTime() + 30 * 60_000), totalPlayMinutes: 30 },
        { playerId: playerIds[3], roomId: roomIds[3], status: "completed", startedAt: activeAt, endedAt: new Date(activeAt.getTime() + 90 * 60_000), totalPlayMinutes: 90 },
      ],
    });
    await db.playerCard.createMany({ data: [
      { playerId: playerIds[0], roomId: roomIds[0], cardNumber: `${fixtureKey}-recent`, registeredByActorType: "admin", registeredByActorId: "qa-admin" },
      { playerId: playerIds[0], roomId: roomIds[2], cardNumber: `${fixtureKey}-card`, registeredByActorType: "admin", registeredByActorId: "qa-admin" },
    ] });
  });

  beforeEach(() => { requireAdminMock.mockResolvedValue({ id: "qa-admin", role: "admin" }); });
  afterEach(() => { vi.restoreAllMocks(); });
  afterAll(async () => {
    if (databaseVerified) {
      // Only this suite's new fixtures are removed; shared country and ledger data are untouched.
      await db.playerCard.deleteMany({ where: { playerId: { in: playerIds } } });
      await db.session.deleteMany({ where: { playerId: { in: playerIds } } });
      await db.player.deleteMany({ where: { id: { in: playerIds } } });
      await db.pokerRoom.deleteMany({ where: { id: { in: roomIds } } });
    }
    await disconnectDatabase();
    vi.unstubAllEnvs();
  });

  test("200件より古い稼働時間と店舗を含め、カードの店舗と重複なく返す", async () => {
    const response = await GET(request({ q: playerIds[0] }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.total).toBe(1);
    expect(body.items).toEqual(body.players);
    expect(body.players).toHaveLength(1);
    expect(body.players[0]).toMatchObject({
      id: playerIds[0], cumulativePlayMinutes: 12_120, lastActiveAt: activeAt.toISOString(),
    });
    expect(body.players[0].usedStores.sort()).toEqual(["QA list room 0", "QA list room 1", "QA list room 2"]);
  });

  test("検索とページ境界を維持し、他プレイヤーの集計を混ぜない", async () => {
    const first = await (await GET(request({ pageSize: "1" }))).json();
    expect(first.total).toBe(4);
    expect(first.nextCursor).toBe(playerIds[0]);
    expect(first.items).toHaveLength(1);
    expect(first.items[0].cumulativePlayMinutes).toBe(12_120);
    const second = await (await GET(request({ pageSize: "1", cursor: first.nextCursor }))).json();
    expect(second.items).toHaveLength(1);
    expect(second.items[0]).toMatchObject({ id: playerIds[1], cumulativePlayMinutes: 30, usedStores: ["QA list room 3"], lastActiveAt: recordedLastActiveAt.toISOString() });
    expect(second.nextCursor).toBe(playerIds[1]);
  });

  test("履歴のないプレイヤーと検索結果なしを正しく返す", async () => {
    const body = await (await GET(request({ q: playerIds[2] }))).json();
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ id: playerIds[2], cumulativePlayMinutes: 0, usedStores: [], lastActiveAt: null });
    expect(await (await GET(request({ q: `${fixtureKey}-missing` }))).json()).toEqual({ total: 0, items: [], players: [], nextCursor: null });
  });

  test.each([401, 403])("認証・権限エラー%sではプレイヤーを読み取らない", async (statusCode) => {
    requireAdminMock.mockRejectedValueOnce(Object.assign(new Error("denied"), { name: "AuthError", statusCode }));
    const read = vi.spyOn(db.player, "findMany");
    expect((await GET(request())).status).toBe(statusCode);
    expect(read).not.toHaveBeenCalled();
  });

  test("DBエラーを空の正常一覧として返さない", async () => {
    vi.spyOn(db.player, "count").mockRejectedValueOnce(new Error("database unavailable"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "プレイヤー一覧の取得に失敗しました" });
  });
});
