import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

import {
  adminPointStatuses,
  getJstDayRange,
  loadAdminPointPage,
  loadAdminPointSummary,
  type AdminPointEntryWithoutCurrentBalance,
  type AdminPointPageQueries,
  type AdminPointPageRepository,
  type AdminPointSummaryQueries,
} from "../src/lib/points/admin-point-page";
import {
  createAdminPointPollingController,
  type AdminPointPollingState,
} from "../src/lib/admin/point-approval-polling";

const CREATED_AT = new Date("2026-08-18T03:00:00.000Z");

function makeEntry(
  index: number,
  overrides: Partial<AdminPointEntryWithoutCurrentBalance> = {},
): AdminPointEntryWithoutCurrentBalance {
  return {
    id: `entry-${String(index).padStart(3, "0")}`,
    playerId: `player-${String(index).padStart(3, "0")}`,
    playerName: `Player ${index}`,
    playerEmail: `player-${index}@example.com`,
    roomName: `Shop ${index}`,
    sessionId: `session-${String(index).padStart(3, "0")}`,
    sessionStartedAt: CREATED_AT.toISOString(),
    sessionEndedAt: null,
    sessionPlayMinutes: 60,
    entryType: "grant",
    pointsDelta: 10,
    balanceAfter: 0,
    status: "pending",
    note: null,
    createdAt: CREATED_AT.toISOString(),
    approvedAt: null,
    approvedByActorType: null,
    effectiveAt: CREATED_AT.toISOString(),
    ...overrides,
  };
}

function statusMatches(
  status: string,
  wanted: string | { in: string[] },
): boolean {
  return typeof wanted === "string" ? status === wanted : wanted.in.includes(status);
}

function makeRepository(entries: AdminPointEntryWithoutCurrentBalance[]) {
  const pageQueries: Parameters<AdminPointPageQueries["findEntries"]>[0][] = [];
  const balanceQueries: Parameters<AdminPointPageQueries["findConfirmedLedgerEntries"]>[0][] = [];
  let transactions = 0;

  const repository: AdminPointPageRepository = {
    runInTransaction: async (operation) => {
      transactions += 1;
      const queries: AdminPointPageQueries = {
        countEntries: async ({ where }) =>
          entries.filter(
            (entry) =>
              where.entryType.in.includes(entry.entryType) &&
              statusMatches(entry.status, where.status),
          ).length,
        findEntries: async (query) => {
          pageQueries.push(query);
          return entries
            .filter(
              (entry) =>
                query.where.entryType.in.includes(entry.entryType) &&
                statusMatches(entry.status, query.where.status),
            )
            .sort(
              (left, right) =>
                right.createdAt.localeCompare(left.createdAt) ||
                right.id.localeCompare(left.id),
            )
            .slice(query.skip, query.skip + query.take);
        },
        findConfirmedLedgerEntries: async (query) => {
          balanceQueries.push(query);
          return query.where.playerId.in.map((playerId, index) => ({
            id: `balance-${index}`,
            playerId,
            entryType: "grant",
            pointsDelta: 100,
            effectiveAt: new Date("2026-08-17T00:00:00.000Z"),
            expiresAt: null,
            createdAt: new Date("2026-08-17T00:00:00.000Z"),
          }));
        },
      };
      return operation(queries);
    },
  };

  return {
    repository,
    pageQueries,
    balanceQueries,
    transactionCount: () => transactions,
  };
}

test.describe("ADM-POINT-01 server pagination and aggregate", () => {
  test("TC-ADM-POINT-01-A: 201 rows return 50 on page 1 and one on page 5", async () => {
    const rows = Array.from({ length: 201 }, (_, index) => makeEntry(index + 1));
    const fake = makeRepository(rows);

    const first = await loadAdminPointPage(
      { filter: "pending", page: 1, pageSize: 50 },
      fake.repository,
      CREATED_AT,
    );
    const last = await loadAdminPointPage(
      { filter: "pending", page: 5, pageSize: 50 },
      fake.repository,
      CREATED_AT,
    );

    expect(first.items).toHaveLength(50);
    expect(first).toMatchObject({ page: 1, pageSize: 50, total: 201, totalPages: 5 });
    expect(last.items).toHaveLength(1);
    expect(last).toMatchObject({ page: 5, pageSize: 50, total: 201, totalPages: 5 });
    expect(fake.pageQueries).toEqual([
      {
        where: {
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
          status: "pending",
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 0,
        take: 50,
      },
      {
        where: {
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
          status: "pending",
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 200,
        take: 50,
      },
    ]);
    expect(fake.transactionCount()).toBe(2);
  });

  test("an out-of-range request resolves to the effective last page", async () => {
    const fake = makeRepository(Array.from({ length: 51 }, (_, index) => makeEntry(index + 1)));

    const result = await loadAdminPointPage(
      { filter: "pending", page: 99, pageSize: 50 },
      fake.repository,
      CREATED_AT,
    );

    expect(result).toMatchObject({ page: 2, total: 51, totalPages: 2 });
    expect(result.items).toHaveLength(1);
    expect(fake.pageQueries[0].skip).toBe(50);
  });

  test("TC-ADM-POINT-01-B: invalid page and pageSize reject before repository access", async () => {
    const fake = makeRepository([]);
    const invalidParams = [
      { filter: "pending", page: 0, pageSize: 50 },
      { filter: "pending", page: 1.5, pageSize: 50 },
      { filter: "pending", page: 1, pageSize: 20 },
      { filter: "pending", page: 1, pageSize: 101 },
      { filter: "pending", page: 1, pageSize: 200 },
      { filter: "applied", page: 1, pageSize: 50 },
    ];

    for (const params of invalidParams) {
      await expect(loadAdminPointPage(params, fake.repository, CREATED_AT)).rejects.toThrow(
        "ポイント一覧の条件が不正です",
      );
    }
    expect(fake.transactionCount()).toBe(0);
  });

  test("TC-ADM-POINT-01-C: identical createdAt uses id desc without duplicate or omission", async () => {
    const rows = Array.from({ length: 75 }, (_, index) =>
      makeEntry(index + 1, { createdAt: CREATED_AT.toISOString() }),
    );
    const fake = makeRepository(rows);

    const first = await loadAdminPointPage(
      { filter: "pending", page: 1, pageSize: 50 },
      fake.repository,
      CREATED_AT,
    );
    const second = await loadAdminPointPage(
      { filter: "pending", page: 2, pageSize: 50 },
      fake.repository,
      CREATED_AT,
    );
    const ids = [...first.items, ...second.items].map((entry) => entry.id);

    expect(ids).toHaveLength(75);
    expect(new Set(ids).size).toBe(75);
    expect(ids[0]).toBe("entry-075");
    expect(ids.at(-1)).toBe("entry-001");
  });

  test("TC-ADM-POINT-01-D: dashboard summary counts and sums all 201 rows independently of a page", async () => {
    const rows = Array.from({ length: 201 }, (_, index) =>
      makeEntry(index + 1, { pointsDelta: 2 }),
    );
    const countArgs: unknown[] = [];
    const aggregateArgs: unknown[] = [];
    const queries: AdminPointSummaryQueries = {
      countPendingEntries: async (args) => {
        countArgs.push(args);
        return rows.length;
      },
      aggregateTodayPendingPoints: async (args) => {
        aggregateArgs.push(args);
        return { _sum: { pointsDelta: 402 } };
      },
    };

    const summary = await loadAdminPointSummary(CREATED_AT, queries);

    expect(summary).toEqual({ pendingCount: 201, todayPendingPoints: 402 });
    expect(countArgs).toEqual([
      {
        where: {
          status: "pending",
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
        },
      },
    ]);
    expect(aggregateArgs).toEqual([
      {
        where: {
          status: "pending",
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
          createdAt: {
            gte: new Date("2026-08-17T15:00:00.000Z"),
            lt: new Date("2026-08-18T15:00:00.000Z"),
          },
        },
        _sum: { pointsDelta: true },
      },
    ]);
  });

  test("TC-ADM-POINT-01-E: 50 players use one batch confirmed-ledger lookup", async () => {
    const rows = Array.from({ length: 50 }, (_, index) => makeEntry(index + 1));
    const fake = makeRepository(rows);

    const page = await loadAdminPointPage(
      { filter: "pending", page: 1, pageSize: 50 },
      fake.repository,
      CREATED_AT,
    );

    expect(fake.balanceQueries).toHaveLength(1);
    expect(fake.balanceQueries[0].where.playerId.in).toHaveLength(50);
    expect(fake.balanceQueries[0]).toMatchObject({
      where: {
        status: { in: ["approved", "applied"] },
        effectiveAt: { lte: CREATED_AT },
      },
      orderBy: [{ effectiveAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
    expect(page.items.every((entry) => entry.currentBalance === 100)).toBe(true);
  });

  test("JST day helper returns a half-open midnight range", () => {
    expect(getJstDayRange(CREATED_AT)).toEqual({
      start: new Date("2026-08-17T15:00:00.000Z"),
      end: new Date("2026-08-18T15:00:00.000Z"),
    });
  });
});

test.describe("ADM-POINT-02 status semantics", () => {
  test("TC-ADM-POINT-02-A: confirmed includes approved and applied", () => {
    expect(adminPointStatuses("confirmed")).toEqual(["approved", "applied"]);
  });

  test("TC-ADM-POINT-02-B: all includes every supported status", () => {
    expect(adminPointStatuses("all")).toEqual([
      "pending",
      "approved",
      "applied",
      "rejected",
    ]);
  });

  test("TC-ADM-POINT-02-C: pending and rejected map exactly", () => {
    expect(adminPointStatuses("pending")).toEqual(["pending"]);
    expect(adminPointStatuses("rejected")).toEqual(["rejected"]);
  });
});

type PageValue = { items: Array<{ id: string }>; page: number; total: number };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

test.describe("ADM-POINT-03 authenticated single-flight polling", () => {
  test("TC-ADM-POINT-03-A/B: failure retains rows and retry success clears the error", async () => {
    let attempt = 0;
    const states: AdminPointPollingState<PageValue>[] = [];
    const controller = createAdminPointPollingController({
      initialData: { items: [{ id: "existing" }], page: 2, total: 51 },
      load: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("network detail must not escape");
        return { items: [{ id: "retried" }], page: 1, total: 1 };
      },
      onState: (state) => states.push(state),
      setTimer: () => 1,
      clearTimer: () => undefined,
    });

    await controller.start();
    expect(controller.getState()).toEqual({
      data: { items: [{ id: "existing" }], page: 2, total: 51 },
      error: "ポイント申請を取得できませんでした。もう一度お試しください。",
      loading: false,
    });

    await controller.retry();
    expect(controller.getState()).toEqual({
      data: { items: [{ id: "retried" }], page: 1, total: 1 },
      error: null,
      loading: false,
    });
    expect(states.at(-1)?.error).toBeNull();
  });

  test("TC-ADM-POINT-03-C: changing filter starts one immediate load for the new params", async () => {
    const loadedFilters: string[] = [];
    const makeController = (filter: string) =>
      createAdminPointPollingController({
        initialData: { items: [], page: 1, total: 0 },
        load: async () => {
          loadedFilters.push(filter);
          return { items: [], page: 1, total: 0 };
        },
        onState: () => undefined,
        setTimer: () => filter,
        clearTimer: () => undefined,
      });

    const pending = makeController("pending");
    await pending.start();
    pending.stop();
    const confirmed = makeController("confirmed");
    await confirmed.start();

    expect(loadedFilters).toEqual(["pending", "confirmed"]);
  });

  test("TC-ADM-POINT-03-D: stop ignores later ticks and in-flight completion; tick never overlaps", async () => {
    const request = deferred<PageValue>();
    let attempts = 0;
    let tick: (() => void) | undefined;
    let clearCount = 0;
    const states: AdminPointPollingState<PageValue>[] = [];
    const controller = createAdminPointPollingController({
      initialData: { items: [], page: 1, total: 0 },
      load: () => {
        attempts += 1;
        return request.promise;
      },
      onState: (state) => states.push(state),
      setTimer: (callback) => {
        tick = callback;
        return 7;
      },
      clearTimer: (timer) => {
        expect(timer).toBe(7);
        clearCount += 1;
      },
    });

    const first = controller.start();
    await Promise.resolve();
    tick?.();
    expect(attempts).toBe(1);

    controller.stop();
    const stateCountAfterStop = states.length;
    tick?.();
    request.resolve({ items: [{ id: "late" }], page: 1, total: 1 });
    await first;

    expect(attempts).toBe(1);
    expect(clearCount).toBe(1);
    expect(states).toHaveLength(stateCountAfterStop);
    expect(controller.getState().data.items).toEqual([]);
  });

  test("mutation during an in-flight poll queues one coalesced authoritative refresh", async () => {
    const stalePoll = deferred<PageValue>();
    const freshRefresh = deferred<PageValue>();
    let attempts = 0;
    const controller = createAdminPointPollingController({
      initialData: { items: [{ id: "before-mutation" }], page: 1, total: 1 },
      load: () => {
        attempts += 1;
        return attempts === 1 ? stalePoll.promise : freshRefresh.promise;
      },
      onState: () => undefined,
      setTimer: () => 1,
      clearTimer: () => undefined,
    });

    const poll = controller.start();
    await Promise.resolve();
    expect(attempts).toBe(1);

    expect(typeof controller.refreshAfterMutation).toBe("function");
    if (typeof controller.refreshAfterMutation !== "function") return;
    const firstMutationRefresh = controller.refreshAfterMutation();
    const coalescedMutationRefresh = controller.refreshAfterMutation();
    expect(coalescedMutationRefresh).toBe(firstMutationRefresh);
    expect(attempts).toBe(1);

    stalePoll.resolve({ items: [{ id: "stale-snapshot" }], page: 1, total: 1 });
    await poll;
    await Promise.resolve();
    await Promise.resolve();
    expect(attempts).toBe(2);

    freshRefresh.resolve({ items: [{ id: "after-mutation" }], page: 1, total: 1 });
    await firstMutationRefresh;

    expect(attempts).toBe(2);
    expect(controller.getState().data.items).toEqual([{ id: "after-mutation" }]);
  });
});

function descendants<T extends ts.Node>(
  root: ts.Node,
  predicate: (node: ts.Node) => node is T,
): T[] {
  const matches: T[] = [];
  const visit = (node: ts.Node) => {
    if (predicate(node)) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return matches;
}

test("points action wires one RepeatableRead snapshot to tx-scoped page and batch-ledger delegates", () => {
  const actionPath = path.resolve(process.cwd(), "src/lib/actions/points.ts");
  const actionSource = ts.createSourceFile(
    actionPath,
    readFileSync(actionPath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const action = descendants(actionSource, ts.isFunctionDeclaration).find(
    (node) => node.name?.text === "getAdminPointEntries",
  );
  if (!action) throw new Error("getAdminPointEntries wiring is missing");

  const actionText = action.getText(actionSource);
  const calls = descendants(action, ts.isCallExpression).map((call) =>
    call.expression.getText(actionSource),
  );
  const isolationLevels = descendants(action, ts.isPropertyAssignment)
    .filter((property) => property.name.getText(actionSource) === "isolationLevel")
    .map((property) => property.initializer.getText(actionSource));

  expect(calls.filter((call) => call === "db.$transaction")).toHaveLength(1);
  expect(isolationLevels).toEqual(['"RepeatableRead"']);
  expect(calls.filter((call) => call === "tx.pointLedgerEntry.count")).toHaveLength(1);
  expect(calls.filter((call) => call === "tx.pointLedgerEntry.findMany")).toHaveLength(2);
  expect(actionText).toContain("findConfirmedLedgerEntries");
  expect(actionText).toContain("tx.pointLedgerEntry.findMany(args)");
  expect(actionText).not.toContain("calculatePlayerBalance(");
  expect(actionText).not.toContain("db.pointLedgerEntry.findMany");
});

test.describe("ADM-POINT-04 markup preconditions (computed-style gate: Task 10A)", () => {
  const pagePath = path.resolve(
    process.cwd(),
    "src/app/(admin)/admin/point-approvals/page.tsx",
  );
  const sourceText = readFileSync(pagePath, "utf8");
  const source = ts.createSourceFile(
    pagePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );

  test("production wiring starts one controller only for an authenticated admin", () => {
    expect(sourceText).toContain("createAdminPointPollingController");
    expect(sourceText).toContain(
      'status === "authenticated" && sessionData?.user?.role === "admin"',
    );
    expect(sourceText).toContain("controller.start()");
    expect(sourceText).toContain("controller.stop()");
    expect(sourceText).toContain("getAdminPointEntries({ filter, page, pageSize })");
    expect(sourceText).toContain("controllerRef.current?.retry()");
    expect(
      sourceText.match(/controllerRef\.current\?\.refreshAfterMutation\(\)/g) ?? [],
    ).toHaveLength(3);
    expect(sourceText).not.toContain("await controllerRef.current?.load()");
    expect(sourceText).toContain("再試行");
  });

  test("TC-ADM-POINT-04-A markup declares a one-line right-aligned 付与pt column", () => {
    const cells = descendants(
      source,
      (node): node is ts.JsxElement => ts.isJsxElement(node),
    );
    const amountHeader = cells.find(
      (node) =>
        node.openingElement.tagName.getText(source) === "TH" &&
        node.getText(source).includes("付与pt"),
    );
    const amountCell = cells.find(
      (node) =>
        node.openingElement.tagName.getText(source) === "TD" &&
        node.getText(source).includes("pointsDelta"),
    );

    expect(amountHeader?.openingElement.getText(source)).toContain("text-right");
    expect(amountHeader?.openingElement.getText(source)).toContain("whitespace-nowrap");
    expect(amountCell?.openingElement.getText(source)).toContain("text-right");
    expect(amountCell?.openingElement.getText(source)).toContain("whitespace-nowrap");
    expect(amountCell?.getText(source)).toContain(" pt");
  });

  test("TC-ADM-POINT-04-B markup declares column minimums; 560px computed style remains Task 10A", () => {
    const pageSource = source.getText();

    expect(pageSource).toContain('className="min-w-[220px]');
    expect(pageSource).toContain('className="min-w-[160px]');
    expect(pageSource).toContain('className="min-w-[110px]');
    expect(pageSource).toContain('className="min-w-[150px]');
    expect(pageSource).not.toContain("<DataTable paginated stickyActions>");
  });
});
