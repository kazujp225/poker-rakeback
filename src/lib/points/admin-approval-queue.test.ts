import { expect, test, vi } from "vitest";
import type { AdminSessionBuyin } from "@/lib/actions/sessions";
import type { AdminPointEntry, AdminPointPageParams } from "./admin-point-page";
import { loadAdminApprovalQueue } from "./admin-approval-queue";

function ledger(index: number): AdminPointEntry {
  return {
    id: `grant-${index}`, playerId: "player", playerName: "Player", playerEmail: null,
    roomName: "Room", sessionId: null, sessionStartedAt: null, sessionEndedAt: null,
    sessionPlayMinutes: null, entryType: "grant", pointsDelta: 100,
    balanceAfter: 100, currentBalance: 0, status: "pending", note: null,
    createdAt: new Date(Date.UTC(2026, 9, 19, 0, 0, 1000 - index * 2)).toISOString(),
    approvedAt: null, approvedByActorType: null, effectiveAt: "2026-10-19T00:00:00Z",
  };
}

function buyin(id: string, seconds: number, status = "pending", points: number | null = 400): AdminSessionBuyin {
  return {
    id, points, status, player: { screenName: "Player", realNameAlpha: "PLAYER", email: "player@example.test" },
    roomName: "Room", timezone: "Asia/Tokyo", startedAt: "2026-10-19T00:00:00Z",
    occurredAt: new Date(Date.UTC(2026, 9, 19, 0, 0, seconds)).toISOString(),
    rateLabel: "10/20", rateAmountMinor: 10, currencyCode: "JPY", buyinCount: 1,
  };
}

function loader(rows: AdminPointEntry[]) {
  return vi.fn(async (params: AdminPointPageParams) => ({
    items: rows.slice((params.page - 1) * params.pageSize, params.page * params.pageSize),
    total: rows.length, totalPages: Math.max(1, Math.ceil(rows.length / params.pageSize)),
    page: params.page, pageSize: params.pageSize,
  }));
}

test("バイインだけでも1つの一覧に表示し、設定未確定を0ptと区別する", async () => {
  const result = await loadAdminApprovalQueue(
    { filter: "pending", page: 1, pageSize: 10 },
    [buyin("pending", 1000), buyin("unconfigured", 999, "pending", null), buyin("approved", 998, "approved")],
    loader([]),
  );
  expect(result.total).toBe(2);
  expect(result.items.map((row) => row.id)).toEqual(["buyin:pending", "buyin:unconfigured"]);
  expect(result.items[1].pointsUnavailable).toBe(true);
});

test("異なる種類で元のIDが同じでも、選択キーは重複しない", async () => {
  const result = await loadAdminApprovalQueue(
    { filter: "pending", page: 1, pageSize: 10 }, [buyin("grant-0", 999)], loader([ledger(0)]),
  );
  expect(result.items.map((row) => row.id)).toEqual(["ledger:grant-0", "buyin:grant-0"]);
});

test.each([1, 2, 5, 10, 20, 27, 99])("混在した一覧のページ%dで欠落・重複なく正しい順序になる", async (page) => {
  const rows = Array.from({ length: 260 }, (_, index) => ledger(index));
  const buyins = [buyin("first", 1100), buyin("middle", 801), buyin("last", 0)];
  const orderedIds = [
    "buyin:first",
    ...rows.slice(0, 100).map((row) => `ledger:${row.id}`),
    "buyin:middle",
    ...rows.slice(100).map((row) => `ledger:${row.id}`),
    "buyin:last",
  ];
  const result = await loadAdminApprovalQueue({ filter: "pending", page, pageSize: 10 }, buyins, loader(rows));
  const safePage = Math.min(page, 27);
  expect(result.total).toBe(263);
  expect(result.page).toBe(safePage);
  expect(result.items.map((row) => row.id)).toEqual(orderedIds.slice((safePage - 1) * 10, safePage * 10));
});

test.each(["confirmed", "rejected", "all"] as const)("%sフィルターでは承認済みバイインを台帳と二重表示しない", async (filter) => {
  const result = await loadAdminApprovalQueue(
    { filter, page: 1, pageSize: 10 },
    [buyin("pending", 1000), buyin("rejected", 999, "rejected"), buyin("approved", 998, "approved")],
    loader([]),
  );
  expect(result.items.map((row) => row.sourceId)).toEqual(
    filter === "confirmed" ? [] : filter === "rejected" ? ["rejected"] : ["pending", "rejected"],
  );
});

test.each(["confirmed", "all"] as const)("%sには台帳が作られない0pt承認の履歴を残す", async (filter) => {
  const result = await loadAdminApprovalQueue(
    { filter, page: 1, pageSize: 10 },
    [buyin("zero-approved", 1000, "approved", 0), buyin("granted", 999, "approved", 400)],
    loader([]),
  );
  expect(result.items.map((row) => row.sourceId)).toEqual(["zero-approved"]);
  expect(result.items[0]).toMatchObject({ status: "approved", pointsDelta: 0, pointsUnavailable: false });
});

test("各行に店舗のタイムゾーンを持たせ、稼働の時刻を店舗の現地時刻で表示できる", async () => {
  const manilaBuyin = { ...buyin("manila", 999), timezone: "Asia/Manila" };
  const manilaLedger = { ...ledger(0), roomTimezone: "Asia/Manila" };
  const result = await loadAdminApprovalQueue(
    { filter: "pending", page: 1, pageSize: 10 }, [manilaBuyin], loader([manilaLedger]),
  );
  expect(result.items.map((row) => [row.id, row.roomTimezone])).toEqual([
    ["ledger:grant-0", "Asia/Manila"],
    ["buyin:manila", "Asia/Manila"],
  ]);
});
