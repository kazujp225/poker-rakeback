import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { z } from "zod";

const HELPER_PATH = "src/lib/admin/movements.ts";
const ACTION_PATH = "src/lib/actions/movements.ts";
const PAGE_PATH = "src/app/(admin)/admin/movements/page.tsx";

type LoadedModule = Record<string, unknown>;

type MovementService = {
  loadMovementPage: (
    input: { query?: string; page: number; pageSize: 25 | 50 | 100 },
    repository: MovementRepository,
  ) => Promise<MovementPage>;
  createMovementRequestController: <T>(options: {
    initialData: T | null;
    load: () => Promise<T>;
    onState: (state: RequestState<T>) => void;
  }) => RequestController<T>;
};

type MovementPage = {
  items: Array<{
    event: { id: string; eventType: string; occurredAt: string; createdAt: string };
    session: { id: string };
    player: { id: string; screenName: string; realNameAlpha: string; email: string };
    room: { id: string; name: string };
    from: Location | null;
    to: Location;
    actor: { type: string; id: string };
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type Location = {
  tableId: string | null;
  tableName: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
};

type TransferRow = {
  id: string;
  sessionId: string;
  eventType: string;
  occurredAt: Date;
  createdAt: Date;
  tableId: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
  performedByActorType: string;
  performedByActorId: string;
  session: {
    id: string;
    player: { id: string; screenName: string; realNameAlpha: string; email: string };
    room: { id: string; name: string };
  };
};

type SessionEventRow = {
  id: string;
  sessionId: string;
  occurredAt: Date;
  createdAt: Date;
  tableId: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
};

type MovementRepository = {
  countTransfers: (args: Record<string, unknown>) => Promise<number>;
  findTransfers: (args: Record<string, unknown>) => Promise<TransferRow[]>;
  findSessionEvents: (args: Record<string, unknown>) => Promise<SessionEventRow[]>;
  findTables: (args: Record<string, unknown>) => Promise<Array<{ id: string; name: string }>>;
};

type RequestState<T> = { data: T | null; loading: boolean; error: string | null };
type RequestController<T> = {
  start: () => Promise<RequestState<T>>;
  retry: () => Promise<RequestState<T>>;
  stop: () => void;
  getState: () => RequestState<T>;
};

function loadTypeScriptModule(
  relativePath: string,
  dependencies: Record<string, unknown> = {},
): LoadedModule {
  const absolutePath = path.resolve(process.cwd(), relativePath);
  expect(existsSync(absolutePath), `${relativePath} must exist`).toBe(true);
  if (!existsSync(absolutePath)) return {};
  const output = ts.transpileModule(readFileSync(absolutePath, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: absolutePath,
  }).outputText;
  const module = { exports: {} as LoadedModule };
  const requireModule = (specifier: string) => {
    if (Object.prototype.hasOwnProperty.call(dependencies, specifier)) {
      return dependencies[specifier];
    }
    throw new Error(`Unexpected test dependency: ${specifier}`);
  };
  new Function("require", "exports", "module", output)(requireModule, module.exports, module);
  return module.exports;
}

function loadService(): MovementService {
  return loadTypeScriptModule(HELPER_PATH) as unknown as MovementService;
}

const at = (iso: string) => new Date(iso);

function event(
  id: string,
  tableId: string | null,
  occurredAt: string,
  createdAt: string,
  overrides: Partial<SessionEventRow> = {},
): SessionEventRow {
  return {
    id,
    sessionId: "session-1",
    tableId,
    rateLabel: tableId ? `${tableId}-rate` : null,
    rateAmountMinor: tableId ? 200 : null,
    currencyCode: tableId ? "JPY" : null,
    occurredAt: at(occurredAt),
    createdAt: at(createdAt),
    ...overrides,
  };
}

function transfer(
  id: string,
  tableId: string | null,
  occurredAt = "2026-08-18T02:00:00.000Z",
  createdAt = "2026-08-18T02:00:01.000Z",
  sessionId = "session-1",
): TransferRow {
  return {
    id,
    sessionId,
    eventType: "transfer",
    tableId,
    rateLabel: tableId ? `${tableId}-rate` : null,
    rateAmountMinor: tableId ? 400 : null,
    currencyCode: tableId ? "JPY" : null,
    occurredAt: at(occurredAt),
    createdAt: at(createdAt),
    performedByActorType: "shop_staff",
    performedByActorId: "staff-1",
    session: {
      id: sessionId,
      player: {
        id: `player-${sessionId}`,
        screenName: "Alice",
        realNameAlpha: "ALICE TEST",
        email: "alice@example.com",
      },
      room: { id: "room-1", name: "Tokyo Room" },
    },
  };
}

function makeRepository(rows: TransferRow[], events: SessionEventRow[]) {
  const calls = {
    count: [] as Record<string, unknown>[],
    transfers: [] as Record<string, unknown>[],
    events: [] as Record<string, unknown>[],
    tables: [] as Record<string, unknown>[],
  };
  const tables = [
    { id: "table-a", name: "Table A" },
    { id: "table-a2", name: "Table A2" },
    { id: "table-b", name: "Table B" },
  ];
  const repository: MovementRepository = {
    countTransfers: async (args) => {
      calls.count.push(args);
      return rows.length;
    },
    findTransfers: async (args) => {
      calls.transfers.push(args);
      const skip = args.skip as number;
      const take = args.take as number;
      return rows.slice(skip, skip + take);
    },
    findSessionEvents: async (args) => {
      calls.events.push(args);
      return events;
    },
    findTables: async (args) => {
      calls.tables.push(args);
      return tables;
    },
  };
  return { repository, calls };
}

test.describe("ADM-MOVE-01 server movement history", () => {
  test("TC-ADM-MOVE-01-A: start A -> transfer B yields from A/to B", async () => {
    const service = loadService();
    expect(typeof service.loadMovementPage).toBe("function");
    if (!service.loadMovementPage) return;
    const row = transfer("transfer-b", "table-b");
    const fake = makeRepository([row], [
      event("start-a", "table-a", "2026-08-18T01:00:00.000Z", "2026-08-18T01:00:01.000Z"),
      event(row.id, "table-b", "2026-08-18T02:00:00.000Z", "2026-08-18T02:00:01.000Z"),
    ]);

    const result = await service.loadMovementPage({ page: 1, pageSize: 50 }, fake.repository);

    expect(result.items[0].from).toEqual({
      tableId: "table-a",
      tableName: "Table A",
      rateLabel: "table-a-rate",
      rateAmountMinor: 200,
      currencyCode: "JPY",
    });
    expect(result.items[0].to.tableId).toBe("table-b");
    expect(result.items[0].to.tableName).toBe("Table B");
  });

  test("TC-ADM-MOVE-01-B: nearest seat-change location becomes from", async () => {
    const service = loadService();
    if (!service.loadMovementPage) return;
    const row = transfer("transfer-b", "table-b");
    const fake = makeRepository([row], [
      event("start-a", "table-a", "2026-08-18T01:00:00.000Z", "2026-08-18T01:00:01.000Z"),
      event("seat-a2", "table-a2", "2026-08-18T01:30:00.000Z", "2026-08-18T01:30:01.000Z"),
      event(row.id, "table-b", "2026-08-18T02:00:00.000Z", "2026-08-18T02:00:01.000Z"),
    ]);

    const result = await service.loadMovementPage({ page: 1, pageSize: 50 }, fake.repository);

    expect(result.items[0].from?.tableId).toBe("table-a2");
  });

  test("TC-ADM-MOVE-01-C: no prior non-null table yields null", async () => {
    const service = loadService();
    if (!service.loadMovementPage) return;
    const row = transfer("transfer-b", "table-b");
    const fake = makeRepository([row], [
      event("break", null, "2026-08-18T01:00:00.000Z", "2026-08-18T01:00:01.000Z"),
      event(row.id, "table-b", "2026-08-18T02:00:00.000Z", "2026-08-18T02:00:01.000Z"),
    ]);

    const result = await service.loadMovementPage({ page: 1, pageSize: 50 }, fake.repository);

    expect(result.items[0].from).toBeNull();
  });

  test("TC-ADM-MOVE-01-D: createdAt/id break equal occurredAt ties deterministically", async () => {
    const service = loadService();
    if (!service.loadMovementPage) return;
    const same = "2026-08-18T02:00:00.000Z";
    const row = transfer("z-transfer", "table-b", same, "2026-08-18T02:00:02.000Z");
    const fake = makeRepository([row], [
      event("a-start", "table-a", same, "2026-08-18T02:00:00.000Z"),
      event("a-seat", "table-a2", same, "2026-08-18T02:00:01.000Z"),
      event(row.id, "table-b", same, "2026-08-18T02:00:02.000Z"),
    ]);

    const result = await service.loadMovementPage({ page: 1, pageSize: 50 }, fake.repository);

    expect(result.items[0].from?.tableId).toBe("table-a2");
    expect(fake.calls.events[0].orderBy).toEqual([
      { occurredAt: "asc" },
      { createdAt: "asc" },
      { id: "asc" },
    ]);
    expect(fake.calls.transfers[0].orderBy).toEqual([
      { occurredAt: "desc" },
      { createdAt: "desc" },
      { id: "desc" },
    ]);
  });

  test("TC-ADM-MOVE-01-E: non-admin rejects before every delegate query", async () => {
    const service = loadService();
    const delegateCalls: string[] = [];
    const db = {
      sessionEvent: {
        count: async () => { delegateCalls.push("count"); return 0; },
        findMany: async () => { delegateCalls.push("event.findMany"); return []; },
      },
      pokerTable: {
        findMany: async () => { delegateCalls.push("table.findMany"); return []; },
      },
    };
    class AuthError extends Error {
      statusCode = 403;
    }
    const requireAdmin = async () => { throw new AuthError("forbidden"); };
    const actions = loadTypeScriptModule(ACTION_PATH, {
      zod: { z },
      "@/lib/db": { db },
      "@/lib/auth/require-role": { requireAdmin },
      "@/lib/admin/movements": service,
    }) as { getAdminMovements?: (input: unknown) => Promise<unknown> };

    await expect(actions.getAdminMovements?.({ page: 1, pageSize: 50 })).rejects.toBeInstanceOf(AuthError);
    expect(delegateCalls).toEqual([]);
  });

  test("TC-ADM-MOVE-01-F: 51 rows at pageSize50 clamps and page2 skips 50", async () => {
    const service = loadService();
    if (!service.loadMovementPage) return;
    const rows = Array.from({ length: 51 }, (_, index) =>
      transfer(`transfer-${String(index).padStart(2, "0")}`, "table-b", undefined, undefined, `session-${index}`),
    );
    const pageTwoRow = rows[50];
    const fake = makeRepository(rows, [
      event("start-last", "table-a", "2026-08-18T01:00:00.000Z", "2026-08-18T01:00:01.000Z", { sessionId: pageTwoRow.sessionId }),
      event(pageTwoRow.id, "table-b", "2026-08-18T02:00:00.000Z", "2026-08-18T02:00:01.000Z", { sessionId: pageTwoRow.sessionId }),
    ]);

    const result = await service.loadMovementPage({ page: 99, pageSize: 50 }, fake.repository);

    expect(result).toMatchObject({ total: 51, page: 2, pageSize: 50, totalPages: 2 });
    expect(result.items).toHaveLength(1);
    expect(fake.calls.transfers[0]).toMatchObject({ skip: 50, take: 50 });
  });

  test("search uses one trimmed case-insensitive four-field where for count and page", async () => {
    const service = loadService();
    if (!service.loadMovementPage) return;
    const fake = makeRepository([], []);

    await service.loadMovementPage({ query: "  alice  ", page: 1, pageSize: 25 }, fake.repository);

    const expectedWhere = {
      eventType: "transfer",
      session: {
        OR: [
          { player: { screenName: { contains: "alice", mode: "insensitive" } } },
          { player: { realNameAlpha: { contains: "alice", mode: "insensitive" } } },
          { player: { email: { contains: "alice", mode: "insensitive" } } },
          { room: { name: { contains: "alice", mode: "insensitive" } } },
        ],
      },
    };
    expect(fake.calls.count[0].where).toEqual(expectedWhere);
    expect(fake.calls.transfers[0].where).toEqual(expectedWhere);
    expect(fake.calls.count[0].where).toBe(fake.calls.transfers[0].where);
  });

  test("many page rows issue one session-event query and one table query and serialize all dates", async () => {
    const service = loadService();
    if (!service.loadMovementPage) return;
    const rows = [
      transfer("transfer-1", "table-b", undefined, undefined, "session-1"),
      transfer("transfer-2", "table-b", undefined, undefined, "session-2"),
    ];
    const fake = makeRepository(rows, [
      event("start-1", "table-a", "2026-08-18T01:00:00.000Z", "2026-08-18T01:00:01.000Z", { sessionId: "session-1" }),
      event("transfer-1", "table-b", "2026-08-18T02:00:00.000Z", "2026-08-18T02:00:01.000Z", { sessionId: "session-1" }),
      event("start-2", "table-a", "2026-08-18T01:00:00.000Z", "2026-08-18T01:00:01.000Z", { sessionId: "session-2" }),
      event("transfer-2", "table-b", "2026-08-18T02:00:00.000Z", "2026-08-18T02:00:01.000Z", { sessionId: "session-2" }),
    ]);

    const result = await service.loadMovementPage({ page: 1, pageSize: 50 }, fake.repository);

    expect(fake.calls.events).toHaveLength(1);
    expect(fake.calls.tables).toHaveLength(1);
    expect(fake.calls.events[0].where).toEqual({ sessionId: { in: ["session-1", "session-2"] } });
    expect(fake.calls.tables[0].where).toEqual({ id: { in: ["table-a", "table-b"] } });
    expect(result.items.every((item) => typeof item.event.occurredAt === "string")).toBe(true);
    expect(result.items.every((item) => typeof item.event.createdAt === "string")).toBe(true);
    expect(result.items[0]).toMatchObject({
      event: { eventType: "transfer" },
      session: { id: "session-1" },
      player: { screenName: "Alice" },
      room: { name: "Tokyo Room" },
      actor: { type: "shop_staff", id: "staff-1" },
    });
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

test.describe("ADM-MOVE-02 page states and request control", () => {
  test("TC-ADM-MOVE-02-A: fixture presentation wires player, room, locations, actor, and store-local time", () => {
    const source = readFileSync(path.resolve(process.cwd(), PAGE_PATH), "utf8");
    for (const token of [
      "movement.player.screenName",
      "movement.player.realNameAlpha",
      "movement.room.name",
      "movement.from",
      "movement.to",
      "movement.actor.type",
      "formatStoreDateTimeYmd(movement.event.occurredAt, movement.roomTimezone)",
      '"不明"',
    ]) {
      expect(source).toContain(token);
    }
  });

  test("TC-ADM-MOVE-02-B: typing updates only draft; submit/clear apply and reset page", () => {
    const source = readFileSync(path.resolve(process.cwd(), PAGE_PATH), "utf8");
    expect(source).toContain("const [draftQuery, setDraftQuery]");
    expect(source).toContain("const [appliedQuery, setAppliedQuery]");
    expect(source).toContain("onChange={(event) => setDraftQuery(event.target.value)}");
    expect(source).toContain("setAppliedQuery(normalizedQuery)");
    expect(source).toContain("getAdminMovements({ query: appliedQuery, page, pageSize })");
    expect(source).toContain("setPage(1)");
    expect(source).toContain("クリア");
  });

  test("TC-ADM-MOVE-02-C: successful empty is data, not an error", async () => {
    const service = loadService();
    expect(typeof service.createMovementRequestController).toBe("function");
    if (!service.createMovementRequestController) return;
    const states: RequestState<{ items: unknown[] }>[] = [];
    const controller = service.createMovementRequestController({
      initialData: null,
      load: async () => ({ items: [] }),
      onState: (state) => states.push(state),
    });

    await controller.start();

    expect(states[0]).toEqual({ data: null, loading: true, error: null });
    expect(controller.getState()).toEqual({ data: { items: [] }, loading: false, error: null });
  });

  test("TC-ADM-MOVE-02-D: throw retains last data and retry replaces it", async () => {
    const service = loadService();
    if (!service.createMovementRequestController) return;
    let attempt = 0;
    const controller = service.createMovementRequestController({
      initialData: { items: ["known"] },
      load: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("offline");
        return { items: ["fresh"] };
      },
      onState: () => undefined,
    });

    await controller.start();
    expect(controller.getState()).toEqual({
      data: { items: ["known"] },
      loading: false,
      error: "移動履歴を取得できませんでした。もう一度お試しください。",
    });

    await controller.retry();
    expect(controller.getState()).toEqual({ data: { items: ["fresh"] }, loading: false, error: null });
  });

  test("TC-ADM-MOVE-02-E: stopped/stale request cannot overwrite a newer page", async () => {
    const service = loadService();
    if (!service.createMovementRequestController) return;
    const oldRequest = deferred<{ page: number }>();
    const newRequest = deferred<{ page: number }>();
    const oldStates: RequestState<{ page: number }>[] = [];
    const newStates: RequestState<{ page: number }>[] = [];
    const oldController = service.createMovementRequestController({
      initialData: { page: 1 },
      load: () => oldRequest.promise,
      onState: (state) => oldStates.push(state),
    });
    const newController = service.createMovementRequestController({
      initialData: { page: 1 },
      load: () => newRequest.promise,
      onState: (state) => newStates.push(state),
    });

    const stale = oldController.start();
    oldController.stop();
    const fresh = newController.start();
    newRequest.resolve({ page: 2 });
    await fresh;
    const oldStateCount = oldStates.length;
    oldRequest.resolve({ page: 1 });
    await stale;

    expect(newController.getState().data).toEqual({ page: 2 });
    expect(oldStates).toHaveLength(oldStateCount);
    expect(newStates.at(-1)?.data).toEqual({ page: 2 });
  });

  test("production page removes mock paging and independently renders error/retry/empty/server paging", () => {
    const source = readFileSync(path.resolve(process.cwd(), PAGE_PATH), "utf8");
    expect(source).not.toContain("useMockStore");
    expect(source).not.toContain("mock-store/selectors");
    expect(source).not.toMatch(/<DataTable\s+paginated/);
    expect(source).toContain('role="alert"');
    expect(source).toContain("再試行");
    expect(source).toContain("移動履歴が見つかりません");
    expect(source).toContain("pageData.total");
    expect(source).toContain("前へ");
    expect(source).toContain("次へ");
    expect(source).toContain("disabled={loading}");
  });
});
