import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { z } from "zod";

const MASTER_ACTION_PATH = "src/lib/actions/master.ts";

type Actor =
  | { id: string; role: "admin" }
  | { id: string; role: "shop_staff"; scopeId: string }
  | { id: string; role: "player" }
  | null;

type MasterActions = {
  getCountries: () => Promise<unknown>;
  getRooms: (countryId?: string) => Promise<unknown>;
  getTables: (roomId: string) => Promise<unknown>;
};

class RuntimeAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

function loadTypeScriptModule(
  relativePath: string,
  dependencies: Record<string, unknown>,
): Record<string, unknown> {
  const absolutePath = path.resolve(process.cwd(), relativePath);
  const output = ts.transpileModule(readFileSync(absolutePath, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: absolutePath,
  }).outputText;
  const module = { exports: {} as Record<string, unknown> };
  const requireModule = (specifier: string) => {
    if (Object.prototype.hasOwnProperty.call(dependencies, specifier)) {
      return dependencies[specifier];
    }
    throw new Error(`Unexpected test dependency: ${specifier}`);
  };
  const evaluate = new Function("require", "exports", "module", output);
  evaluate(requireModule, module.exports, module);
  return module.exports;
}

function makeMasterSeam(actor: Actor) {
  const events: string[] = [];
  const countryQueries: unknown[] = [];
  const roomQueries: unknown[] = [];
  const tableQueries: unknown[] = [];

  const requireAuthenticated = () => {
    if (!actor) throw new RuntimeAuthError("ログインが必要です");
    return actor;
  };
  const requireAdmin = async () => {
    events.push("auth:admin");
    const user = requireAuthenticated();
    if (user.role !== "admin") {
      throw new RuntimeAuthError("この操作の権限がありません", 403);
    }
    return user;
  };
  const requireShopContext = async (roomId: string) => {
    events.push(`auth:room:${roomId}`);
    const user = requireAuthenticated();
    if (user.role === "admin") return user;
    if (user.role === "shop_staff" && user.scopeId === roomId) return user;
    throw new RuntimeAuthError("この店舗へのアクセス権がありません", 403);
  };
  const db = {
    country: {
      findMany: async (args: unknown) => {
        events.push("query:countries");
        countryQueries.push(args);
        return [{ id: "country-1" }];
      },
    },
    pokerRoom: {
      findMany: async (args: unknown) => {
        events.push("query:rooms");
        roomQueries.push(args);
        return [{ id: "room-a" }];
      },
    },
    pokerTable: {
      findMany: async (args: unknown) => {
        events.push("query:tables");
        tableQueries.push(args);
        return [{ id: "table-1" }];
      },
    },
  };
  function unexpectedMutationDependency(): never {
    throw new Error("Master read test must not execute mutation dependencies");
  }
  const loaded = loadTypeScriptModule(MASTER_ACTION_PATH, {
    "@/lib/errors": {
      AppError: unexpectedMutationDependency,
      userFacingMessage: unexpectedMutationDependency,
    },
    "@/lib/sessions/seating-lock": { lockRoomSeating: unexpectedMutationDependency },
    "@/lib/countries/active-country": { lockActiveCountry: unexpectedMutationDependency },
    zod: { z },
    "@/lib/db": { db },
    "@/lib/auth/require-role": {
      AuthError: RuntimeAuthError,
      requireAdmin,
      requireShopContext,
    },
    "@/lib/constants/rate-currencies": {
      RATE_CURRENCY_CODES: ["PHP", "VND", "CNY", "TWD", "JPY", "KRW"],
    },
  });

  return {
    actions: loaded as MasterActions,
    events,
    countryQueries,
    roomQueries,
    tableQueries,
  };
}

async function expectAuthFailure(
  operation: () => Promise<unknown>,
  statusCode: 401 | 403,
) {
  const error = await operation().then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(RuntimeAuthError);
  expect((error as RuntimeAuthError).statusCode).toBe(statusCode);
}

test("TC-ADM-AUTH-01-A: admin succeeds for countries, rooms, and tables after one authorization each", async () => {
  const seam = makeMasterSeam({ id: "admin-1", role: "admin" });

  await expect(seam.actions.getCountries()).resolves.toEqual([{ id: "country-1" }]);
  await expect(seam.actions.getRooms("country-1")).resolves.toEqual([{ id: "room-a" }]);
  await expect(seam.actions.getTables("room-a")).resolves.toEqual([{ id: "table-1" }]);

  expect(seam.events).toEqual([
    "auth:admin",
    "query:countries",
    "auth:admin",
    "query:rooms",
    "auth:room:room-a",
    "query:tables",
  ]);
  expect(seam.countryQueries).toEqual([{
    where: { status: "active" },
    orderBy: { name: "asc" },
  }]);
  expect(seam.roomQueries).toEqual([{
    where: { status: "active", country: { status: "active" }, countryId: "country-1" },
    include: { country: true },
    orderBy: { name: "asc" },
  }]);
  expect(seam.tableQueries).toEqual([{
    where: { roomId: "room-a" },
    include: { rateOption: true, rateOptions: true },
    orderBy: { sortOrder: "asc" },
  }]);
});

test("TC-ADM-AUTH-01-B: same-room staff succeeds only for tables", async () => {
  const seam = makeMasterSeam({
    id: "staff-a",
    role: "shop_staff",
    scopeId: "room-a",
  });

  await expectAuthFailure(() => seam.actions.getCountries(), 403);
  await expectAuthFailure(() => seam.actions.getRooms(), 403);
  await expect(seam.actions.getTables("room-a")).resolves.toEqual([{ id: "table-1" }]);

  expect(seam.countryQueries).toHaveLength(0);
  expect(seam.roomQueries).toHaveLength(0);
  expect(seam.tableQueries).toHaveLength(1);
  expect(seam.events).toEqual([
    "auth:admin",
    "auth:admin",
    "auth:room:room-a",
    "query:tables",
  ]);
});

test("TC-ADM-AUTH-01-C: other-room staff gets 403 before the table query", async () => {
  const seam = makeMasterSeam({
    id: "staff-a",
    role: "shop_staff",
    scopeId: "room-a",
  });

  await expectAuthFailure(() => seam.actions.getTables("room-b"), 403);

  expect(seam.tableQueries).toHaveLength(0);
  expect(seam.events).toEqual(["auth:room:room-b"]);
});

test("TC-ADM-AUTH-01-D: player gets 403 and anonymous gets 401 without any master query", async () => {
  const deniedActors: Array<[Actor, 401 | 403]> = [
    [{ id: "player-1", role: "player" } as const, 403 as const],
    [null, 401 as const],
  ];

  for (const [actor, expectedStatus] of deniedActors) {
    for (const target of ["countries", "rooms", "tables"] as const) {
      const seam = makeMasterSeam(actor);
      const operation = target === "countries"
        ? () => seam.actions.getCountries()
        : target === "rooms"
          ? () => seam.actions.getRooms()
          : () => seam.actions.getTables("room-a");

      await expectAuthFailure(operation, expectedStatus);
      expect(seam.countryQueries).toHaveLength(0);
      expect(seam.roomQueries).toHaveLength(0);
      expect(seam.tableQueries).toHaveLength(0);
    }
  }
});

function functionStatements(functionName: string): string[] {
  const absolutePath = path.resolve(process.cwd(), MASTER_ACTION_PATH);
  const source = ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  let declaration: ts.FunctionDeclaration | undefined;
  source.forEachChild((node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === functionName) {
      declaration = node;
    }
  });
  expect(declaration, `${functionName} must exist`).toBeDefined();
  return declaration?.body?.statements.map((statement) => statement.getText(source)) ?? [];
}

test("production wiring authorizes each master read before its Prisma query", () => {
  const countries = functionStatements("getCountries");
  const rooms = functionStatements("getRooms");
  const tables = functionStatements("getTables");

  expect(countries[0]).toBe("await requireAdmin()");
  expect(countries[1]).toContain("db.country.findMany");
  expect(rooms[0]).toBe("await requireAdmin()");
  expect(rooms[1]).toContain("db.pokerRoom.findMany");
  expect(tables[0]).toBe("await requireShopContext(roomId)");
  expect(tables[1]).toContain("db.pokerTable.findMany");
});
