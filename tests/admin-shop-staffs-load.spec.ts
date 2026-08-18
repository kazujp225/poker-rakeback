import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  createShopStaffDataLoader,
  runShopStaffCreation,
  selectShopStaffRoomId,
} from "../src/lib/admin/shop-staffs-data";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("TC-ADM-STAFF-01-A: initial load fetches both lists once and only defaults an empty room selection", async () => {
  let staffCalls = 0;
  let roomCalls = 0;
  const loader = createShopStaffDataLoader({
    getStaffs: async () => {
      staffCalls += 1;
      return [{ id: "staff-1" }];
    },
    getRooms: async () => {
      roomCalls += 1;
      return [{ id: "room-1", name: "Room One" }];
    },
  });

  await loader.load();

  expect(staffCalls).toBe(1);
  expect(roomCalls).toBe(1);
  expect(loader.getSnapshot()).toMatchObject({
    status: "ready",
    staffs: [{ id: "staff-1" }],
    rooms: [{ id: "room-1", name: "Room One" }],
    error: null,
  });
  expect(selectShopStaffRoomId("", loader.getSnapshot().rooms)).toBe("room-1");
  expect(selectShopStaffRoomId("room-selected", loader.getSnapshot().rooms)).toBe(
    "room-selected",
  );
});

test("TC-ADM-STAFF-01-B: Strict Mode-like double start shares the in-flight Actions", async () => {
  const staffs = deferred<Array<{ id: string }>>();
  const rooms = deferred<Array<{ id: string; name: string }>>();
  let staffCalls = 0;
  let roomCalls = 0;
  const getStaffs = () => {
    staffCalls += 1;
    return staffs.promise;
  };
  const getRooms = () => {
    roomCalls += 1;
    return rooms.promise;
  };
  const first = createShopStaffDataLoader({ getStaffs, getRooms });
  const replay = createShopStaffDataLoader({ getStaffs, getRooms });

  const firstLoad = first.load();
  const replayLoad = replay.load();
  expect(staffCalls).toBe(1);
  expect(roomCalls).toBe(1);

  staffs.resolve([{ id: "staff-1" }]);
  rooms.resolve([{ id: "room-1", name: "Room One" }]);
  await Promise.all([firstLoad, replayLoad]);
  expect(first.getSnapshot().status).toBe("ready");
  expect(replay.getSnapshot().status).toBe("ready");
});

test("TC-ADM-STAFF-01-B2: loaders with different Action pairs remain isolated", async () => {
  const firstStaffs = deferred<Array<{ id: string }>>();
  const firstRooms = deferred<Array<{ id: string; name: string }>>();
  const secondStaffs = deferred<Array<{ id: string }>>();
  const secondRooms = deferred<Array<{ id: string; name: string }>>();
  let firstStaffCalls = 0;
  let firstRoomCalls = 0;
  let secondStaffCalls = 0;
  let secondRoomCalls = 0;
  const first = createShopStaffDataLoader({
    getStaffs: () => {
      firstStaffCalls += 1;
      return firstStaffs.promise;
    },
    getRooms: () => {
      firstRoomCalls += 1;
      return firstRooms.promise;
    },
  });
  const second = createShopStaffDataLoader({
    getStaffs: () => {
      secondStaffCalls += 1;
      return secondStaffs.promise;
    },
    getRooms: () => {
      secondRoomCalls += 1;
      return secondRooms.promise;
    },
  });

  const firstLoad = first.load();
  const secondLoad = second.load();
  secondStaffs.resolve([{ id: "second-staff" }]);
  secondRooms.resolve([{ id: "second-room", name: "Second Room" }]);
  firstStaffs.resolve([{ id: "first-staff" }]);
  firstRooms.resolve([{ id: "first-room", name: "First Room" }]);
  await Promise.all([firstLoad, secondLoad]);

  expect([firstStaffCalls, firstRoomCalls, secondStaffCalls, secondRoomCalls]).toEqual([
    1, 1, 1, 1,
  ]);
  expect(first.getSnapshot()).toMatchObject({
    staffs: [{ id: "first-staff" }],
    rooms: [{ id: "first-room", name: "First Room" }],
  });
  expect(second.getSnapshot()).toMatchObject({
    staffs: [{ id: "second-staff" }],
    rooms: [{ id: "second-room", name: "Second Room" }],
  });
});

test("TC-ADM-STAFF-01-C: failures are not empty success, keep previous data, and retry clears the error", async () => {
  let attempt = 0;
  const getStaffs = async () => {
    attempt += 1;
    if (attempt === 2) throw new Error("temporary failure");
    return [{ id: `staff-${attempt}` }];
  };
  const getRooms = async () => [{ id: "room-1", name: "Room One" }];
  const loader = createShopStaffDataLoader({ getStaffs, getRooms });

  expect(loader.getSnapshot().status).toBe("loading");
  await loader.load();
  await expect(loader.load()).rejects.toThrow("temporary failure");
  expect(loader.getSnapshot()).toMatchObject({
    status: "error",
    staffs: [{ id: "staff-1" }],
    rooms: [{ id: "room-1", name: "Room One" }],
  });
  expect(loader.getSnapshot().error).toContain("一覧の取得に失敗しました");

  await loader.load();
  expect(loader.getSnapshot()).toMatchObject({
    status: "ready",
    staffs: [{ id: "staff-3" }],
    error: null,
  });

  const initiallyFailing = createShopStaffDataLoader({
    getStaffs: async () => {
      throw new Error("initial failure");
    },
    getRooms: async () => [],
  });
  await expect(initiallyFailing.load()).rejects.toThrow("initial failure");
  expect(initiallyFailing.getSnapshot()).toMatchObject({
    status: "error",
    staffs: [],
    rooms: [],
  });
});

test("TC-ADM-STAFF-01-D: concurrent retries dedupe and unsubscribed consumers receive no state writes", async () => {
  const staffs = deferred<Array<{ id: string }>>();
  let calls = 0;
  const loader = createShopStaffDataLoader({
    getStaffs: () => {
      calls += 1;
      return staffs.promise;
    },
    getRooms: async () => [],
  });
  const writes: unknown[] = [];
  const unsubscribe = loader.subscribe((snapshot: unknown) => writes.push(snapshot));

  const first = loader.load();
  const overlapping = loader.load();
  unsubscribe();
  staffs.resolve([{ id: "staff-1" }]);
  await Promise.all([first, overlapping]);

  expect(calls).toBe(1);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ status: "loading" });
});

test("TC-ADM-STAFF-01-E: creation runs once and refreshes only after success with a distinct refresh warning", async () => {
  let createCalls = 0;
  let refreshCalls = 0;
  const success = await runShopStaffCreation({
    create: async () => {
      createCalls += 1;
      return { success: true as const, data: { initialPassword: "secret" } };
    },
    refresh: async () => {
      refreshCalls += 1;
    },
  });
  expect(createCalls).toBe(1);
  expect(refreshCalls).toBe(1);
  expect(success).toMatchObject({ created: true, refreshFailed: false });

  createCalls = 0;
  refreshCalls = 0;
  const createFailure = await runShopStaffCreation({
    create: async () => {
      createCalls += 1;
      return { success: false as const, error: "duplicate" };
    },
    refresh: async () => {
      refreshCalls += 1;
    },
  });
  expect(createCalls).toBe(1);
  expect(refreshCalls).toBe(0);
  expect(createFailure).toEqual({ created: false, error: "duplicate" });

  createCalls = 0;
  refreshCalls = 0;
  const refreshFailure = await runShopStaffCreation({
    create: async () => {
      createCalls += 1;
      return { success: true as const, data: { initialPassword: "secret" } };
    },
    refresh: async () => {
      refreshCalls += 1;
      throw new Error("reload failed");
    },
  });
  expect(createCalls).toBe(1);
  expect(refreshCalls).toBe(1);
  expect(refreshFailure).toMatchObject({
    created: true,
    refreshFailed: true,
    refreshError: "reload failed",
  });
});

test("TC-ADM-STAFF-01-E2: thrown creation errors never expose internal details", async () => {
  let refreshCalls = 0;
  const result = await runShopStaffCreation({
    create: async () => {
      throw new Error("P2002 db.internal.local auth-token=secret");
    },
    refresh: async () => {
      refreshCalls += 1;
    },
  });

  expect(result).toEqual({ created: false, error: "作成に失敗しました" });
  expect(refreshCalls).toBe(0);
  expect(JSON.stringify(result)).not.toContain("P2002");
  expect(JSON.stringify(result)).not.toContain("auth-token");
});

test("page wiring keeps room selection out of load dependencies and renders helper loading/error/retry state", () => {
  const sourceText = readFileSync(
    path.join(process.cwd(), "src/app/(admin)/admin/shop-staffs/page.tsx"),
    "utf8",
  );
  const source = ts.createSourceFile(
    "page.tsx",
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const effects: ts.CallExpression[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "useEffect"
    ) {
      effects.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const dependencies = effects.flatMap((effect) => {
    const deps = effect.arguments[1];
    return deps && ts.isArrayLiteralExpression(deps)
      ? deps.elements.map((element) => element.getText(source))
      : [];
  });

  expect(dependencies).not.toContain("roomId");
  expect(sourceText).toContain("createShopStaffDataLoader");
  expect(sourceText).toContain('loadState.status === "loading"');
  expect(sourceText).toContain('loadState.status === "error"');
  expect(sourceText).toContain("onClick={retryLoad}");
});
