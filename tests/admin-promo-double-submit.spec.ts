import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { z } from "zod";

const CLIENT_HELPER_PATH = "src/lib/admin/promo-approval-single-flight.ts";
const SERVER_CORE_PATH = "src/lib/promo/approve-application.ts";
const PROMO_SCOPE_PATH = "src/lib/promo/scope.ts";
const ROUTE_PATH = "src/app/api/promo/approve/route.ts";
const ACTION_PATH = "src/lib/actions/promo-applications.ts";
const PAGE_PATH = "src/app/(admin)/admin/promo-applications/page.tsx";
const COMMUNICATION_ERROR = "通信に失敗しました。もう一度お試しください。";

type LoadedModule = Record<string, unknown>;

function loadTypeScriptModule(
  relativePath: string,
  dependencies: Record<string, unknown> = {},
): LoadedModule {
  const absolutePath = path.resolve(process.cwd(), relativePath);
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
  const evaluate = new Function("require", "exports", "module", output);
  evaluate(requireModule, module.exports, module);
  return module.exports;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

type ApprovalResponse = {
  ok: boolean;
  json: () => Promise<unknown>;
};

type ClientController = {
  approve: (applicationId: string) => Promise<unknown>;
  isInFlight: (applicationId: string) => boolean;
};

type ClientFactory = (options: {
  request: (applicationId: string) => Promise<ApprovalResponse>;
  refresh: () => Promise<void> | void;
  notify: (message: string, tone: "success" | "danger") => void;
  onInFlightChange: (applicationId: string, inFlight: boolean) => void;
}) => ClientController;

function clientFactory(): ClientFactory | undefined {
  const loaded = loadTypeScriptModule(CLIENT_HELPER_PATH);
  return loaded.createPromoApprovalSingleFlight as ClientFactory | undefined;
}

test.describe("ADM-PROMO-01 client single-flight", () => {
  test("TC-ADM-PROMO-01-A: two synchronous same-ID calls issue one request and one success refresh", async () => {
    const createController = clientFactory();
    expect(typeof createController).toBe("function");
    if (!createController) return;

    const pending = deferred<ApprovalResponse>();
    let requests = 0;
    let refreshes = 0;
    const notifications: Array<[string, string]> = [];
    const states: boolean[] = [];
    const controller = createController({
      request: () => {
        requests += 1;
        return pending.promise;
      },
      refresh: () => {
        refreshes += 1;
      },
      notify: (message, tone) => notifications.push([message, tone]),
      onInFlightChange: (_id, inFlight) => states.push(inFlight),
    });

    const first = controller.approve("application-1");
    const duplicate = controller.approve("application-1");

    expect(requests).toBe(1);
    expect(controller.isInFlight("application-1")).toBe(true);
    expect(states).toEqual([true]);

    pending.resolve({ ok: true, json: async () => ({ success: true }) });
    await Promise.all([first, duplicate]);

    expect(requests).toBe(1);
    expect(refreshes).toBe(1);
    expect(notifications).toEqual([["プロモ申込を承認しました", "success"]]);
    expect(controller.isInFlight("application-1")).toBe(false);
    expect(states).toEqual([true, false]);
  });

  test("TC-ADM-PROMO-01-B: safe HTTP failure retains rows, releases, and permits a successful retry", async () => {
    const createController = clientFactory();
    expect(typeof createController).toBe("function");
    if (!createController) return;

    let requests = 0;
    let refreshes = 0;
    const notifications: Array<[string, string]> = [];
    const controller = createController({
      request: async () => {
        requests += 1;
        return requests === 1
          ? { ok: false, json: async () => ({ error: "安全なサーバーエラー" }) }
          : { ok: true, json: async () => ({ success: true }) };
      },
      refresh: () => {
        refreshes += 1;
      },
      notify: (message, tone) => notifications.push([message, tone]),
      onInFlightChange: () => undefined,
    });

    await controller.approve("application-2");
    expect(refreshes).toBe(0);
    expect(controller.isInFlight("application-2")).toBe(false);
    expect(notifications).toEqual([["安全なサーバーエラー", "danger"]]);

    await controller.approve("application-2");
    expect(requests).toBe(2);
    expect(refreshes).toBe(1);
    expect(controller.isInFlight("application-2")).toBe(false);
  });

  test("TC-ADM-PROMO-01-C: network and non-JSON errors are fixed, handled, and recoverable", async () => {
    const createController = clientFactory();
    expect(typeof createController).toBe("function");
    if (!createController) return;

    for (const request of [
      async () => {
        throw new Error("private network detail");
      },
      async () => ({
        ok: false,
        json: async () => {
          throw new SyntaxError("not json");
        },
      }),
    ]) {
      let refreshes = 0;
      const notifications: Array<[string, string]> = [];
      const controller = createController({
        request,
        refresh: () => {
          refreshes += 1;
        },
        notify: (message, tone) => notifications.push([message, tone]),
        onInFlightChange: () => undefined,
      });

      await expect(controller.approve("application-3")).resolves.toBeDefined();
      expect(refreshes).toBe(0);
      expect(notifications).toEqual([[COMMUNICATION_ERROR, "danger"]]);
      expect(controller.isInFlight("application-3")).toBe(false);
    }
  });

  test("a reload failure stays distinct from a successful approval", async () => {
    const createController = clientFactory();
    expect(typeof createController).toBe("function");
    if (!createController) return;

    const notifications: Array<[string, string]> = [];
    const controller = createController({
      request: async () => ({ ok: true, json: async () => ({ success: true }) }),
      refresh: async () => {
        throw new Error("reload detail");
      },
      notify: (message, tone) => notifications.push([message, tone]),
      onInFlightChange: () => undefined,
    });

    await controller.approve("application-4");

    expect(notifications).toEqual([
      ["プロモ申込を承認しました", "success"],
      ["承認は完了しましたが、一覧の再読み込みに失敗しました。", "danger"],
    ]);
    expect(controller.isInFlight("application-4")).toBe(false);
  });

  test("a successful rejection handles reload failure separately without rejecting", async () => {
    const loaded = loadTypeScriptModule(CLIENT_HELPER_PATH);
    const handleSuccessfulRejection = loaded.handleSuccessfulPromoRejection as
      | ((options: {
          refresh: () => Promise<void> | void;
          notify: (message: string, tone: "info" | "warning") => void;
        }) => Promise<void>)
      | undefined;
    expect(typeof handleSuccessfulRejection).toBe("function");
    if (!handleSuccessfulRejection) return;

    let refreshes = 0;
    const notifications: Array<[string, string]> = [];
    await expect(handleSuccessfulRejection({
      refresh: async () => {
        refreshes += 1;
        throw new Error("reload detail must not escape");
      },
      notify: (message, tone) => notifications.push([message, tone]),
    })).resolves.toBeUndefined();

    expect(refreshes).toBe(1);
    expect(notifications).toEqual([
      ["申込を却下しました", "info"],
      ["却下は完了しましたが、一覧の再読み込みに失敗しました。", "warning"],
    ]);
  });
});

type ApprovalTransaction = {
  promoApplication: {
    findUnique: (args: unknown) => Promise<{ playerId: string } | null>;
    updateMany: (args: unknown) => Promise<{ count: number }>;
  };
  player: {
    updateMany: (args: unknown) => Promise<{ count: number }>;
  };
};

type ApprovalCore = (
  input: { applicationId: string; reviewedByAdminId: string; reviewedAt?: Date },
  runInTransaction: <T>(operation: (tx: ApprovalTransaction) => Promise<T>) => Promise<T>,
) => Promise<void>;

function approvalCoreModule() {
  return loadTypeScriptModule(SERVER_CORE_PATH) as {
    approvePromoApplicationCore?: ApprovalCore;
    PromoApplicationNotFoundError?: new () => Error;
    PromoApplicationAlreadyProcessedError?: new () => Error;
  };
}

function makeApprovalDatabase(options: {
  exists?: boolean;
  initialStatus?: "pending" | "approved" | "rejected";
  forcedCount?: number;
  playerStage?: "tier1" | "tier2_applied" | "tier2_approved" | "tier3";
} = {}) {
  const application = options.exists === false
    ? null
    : { playerId: "player-1", status: options.initialStatus ?? "pending" };
  const findQueries: unknown[] = [];
  const updateQueries: unknown[] = [];
  const playerUpdates: unknown[] = [];
  let status = application?.status;
  let playerStage = options.playerStage ?? "tier1";

  const transaction: ApprovalTransaction = {
    promoApplication: {
      findUnique: async (args) => {
        findQueries.push(args);
        return application ? { playerId: application.playerId } : null;
      },
      updateMany: async (args) => {
        updateQueries.push(args);
        const count = options.forcedCount ?? (status === "pending" ? 1 : 0);
        if (count === 1) status = "approved";
        return { count };
      },
    },
    player: {
      updateMany: async (args) => {
        playerUpdates.push(args);
        const where = args as {
          where?: { registrationStage?: { not?: string } };
          data?: { registrationStage?: "tier2_approved" };
        };
        const count = where.where?.registrationStage?.not === playerStage ? 0 : 1;
        if (count === 1) playerStage = "tier2_approved";
        return { count };
      },
    },
  };
  const runInTransaction = async <T>(operation: (tx: ApprovalTransaction) => Promise<T>) =>
    operation(transaction);

  return {
    findQueries,
    updateQueries,
    playerUpdates,
    getPlayerStage: () => playerStage,
    transaction,
    runInTransaction,
  };
}

test.describe("ADM-PROMO-01 transactional approval core", () => {
  test("TC-ADM-PROMO-01-D: pending conditional winner approves and updates the player once", async () => {
    const loaded = approvalCoreModule();
    expect(typeof loaded.approvePromoApplicationCore).toBe("function");
    if (!loaded.approvePromoApplicationCore) return;
    const fake = makeApprovalDatabase({ forcedCount: 1 });
    const reviewedAt = new Date("2026-08-18T09:00:00.000Z");

    await loaded.approvePromoApplicationCore(
      { applicationId: "application-1", reviewedByAdminId: "admin-1", reviewedAt },
      fake.runInTransaction,
    );

    expect(fake.findQueries).toEqual([
      { where: { id: "application-1" }, select: { playerId: true } },
    ]);
    expect(fake.updateQueries).toEqual([
      {
        where: { id: "application-1", adminStatus: "pending" },
        data: {
          adminStatus: "approved",
          adminReviewedAt: reviewedAt,
          adminReviewedByAdminId: "admin-1",
          adminRejectReason: null,
        },
      },
    ]);
    expect(fake.playerUpdates).toEqual([
      {
        where: { id: "player-1", registrationStage: { not: "tier3" } },
        data: { registrationStage: "tier2_approved" },
      },
    ]);
    expect(fake.getPlayerStage()).toBe("tier2_approved");
  });

  test("TC-ADM-PROMO-01-D2: a tier3 player is never downgraded after approval", async () => {
    const loaded = approvalCoreModule();
    expect(typeof loaded.approvePromoApplicationCore).toBe("function");
    if (!loaded.approvePromoApplicationCore) return;
    const fake = makeApprovalDatabase({ forcedCount: 1, playerStage: "tier3" });

    await loaded.approvePromoApplicationCore(
      { applicationId: "application-1", reviewedByAdminId: "admin-1" },
      fake.runInTransaction,
    );

    expect(fake.playerUpdates).toEqual([
      {
        where: { id: "player-1", registrationStage: { not: "tier3" } },
        data: { registrationStage: "tier2_approved" },
      },
    ]);
    expect(fake.getPlayerStage()).toBe("tier3");
  });

  test("TC-ADM-PROMO-01-E: an existing non-pending row conflicts without a player update", async () => {
    const loaded = approvalCoreModule();
    expect(typeof loaded.approvePromoApplicationCore).toBe("function");
    expect(typeof loaded.PromoApplicationAlreadyProcessedError).toBe("function");
    if (!loaded.approvePromoApplicationCore || !loaded.PromoApplicationAlreadyProcessedError) return;
    const fake = makeApprovalDatabase({ initialStatus: "approved", forcedCount: 0 });

    await expect(
      loaded.approvePromoApplicationCore(
        { applicationId: "application-1", reviewedByAdminId: "admin-1" },
        fake.runInTransaction,
      ),
    ).rejects.toBeInstanceOf(loaded.PromoApplicationAlreadyProcessedError);
    expect(fake.playerUpdates).toHaveLength(0);
  });

  test("TC-ADM-PROMO-01-F: concurrent calls yield one success, one conflict, and one player update", async () => {
    const loaded = approvalCoreModule();
    expect(typeof loaded.approvePromoApplicationCore).toBe("function");
    expect(typeof loaded.PromoApplicationAlreadyProcessedError).toBe("function");
    if (!loaded.approvePromoApplicationCore || !loaded.PromoApplicationAlreadyProcessedError) return;
    const fake = makeApprovalDatabase();

    const results = await Promise.allSettled([
      loaded.approvePromoApplicationCore(
        { applicationId: "application-1", reviewedByAdminId: "admin-1" },
        fake.runInTransaction,
      ),
      loaded.approvePromoApplicationCore(
        { applicationId: "application-1", reviewedByAdminId: "admin-1" },
        fake.runInTransaction,
      ),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(loaded.PromoApplicationAlreadyProcessedError);
    expect(fake.playerUpdates).toHaveLength(1);
  });

  test("TC-ADM-PROMO-01-F: missing row is not-found and never updates the player", async () => {
    const loaded = approvalCoreModule();
    expect(typeof loaded.approvePromoApplicationCore).toBe("function");
    expect(typeof loaded.PromoApplicationNotFoundError).toBe("function");
    if (!loaded.approvePromoApplicationCore || !loaded.PromoApplicationNotFoundError) return;
    const fake = makeApprovalDatabase({ exists: false });

    await expect(
      loaded.approvePromoApplicationCore(
        { applicationId: "missing", reviewedByAdminId: "admin-1" },
        fake.runInTransaction,
      ),
    ).rejects.toBeInstanceOf(loaded.PromoApplicationNotFoundError);
    expect(fake.updateQueries).toHaveLength(0);
    expect(fake.playerUpdates).toHaveLength(0);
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

function functionCalls(relativePath: string, functionName: string): string[] {
  const absolutePath = path.resolve(process.cwd(), relativePath);
  const source = ts.createSourceFile(
    absolutePath,
    readFileSync(absolutePath, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const declaration = descendants(source, ts.isFunctionDeclaration).find(
    (node) => node.name?.text === functionName,
  );
  expect(declaration, `${functionName} must exist in ${relativePath}`).toBeDefined();
  if (!declaration) return [];
  return descendants(declaration, ts.isCallExpression).map((call) =>
    call.expression.getText(source));
}

class RuntimeAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

type JsonResult = { body: unknown; status: number };
type RoutePost = (request: { json: () => Promise<unknown> }) => Promise<JsonResult>;
type ApprovalAction = (applicationId: string) => Promise<unknown>;

function makeExecutionSeam(options: {
  exists?: boolean;
  initialStatus?: "pending" | "approved" | "rejected";
  authError?: RuntimeAuthError;
  databaseError?: Error;
} = {}) {
  const events: string[] = [];
  const fake = makeApprovalDatabase({
    exists: options.exists,
    initialStatus: options.initialStatus,
  });
  const requireAdmin = async () => {
    events.push("auth");
    if (options.authError) throw options.authError;
    return { id: "admin-1", role: "admin" };
  };
  const requireRole = async (..._roles: string[]) => requireAdmin();
  const db = {
    promoApplication: {
      findUnique: async () => options.exists === false
        ? null
        : { countryId: "country-1", promotion: null },
    },
    $transaction: async <T>(operation: (tx: ApprovalTransaction) => Promise<T>) => {
      events.push("transaction");
      if (options.databaseError) throw options.databaseError;
      return operation(fake.transaction);
    },
  };
  const core = approvalCoreModule();
  const scope = loadTypeScriptModule(PROMO_SCOPE_PATH, {
    "@/lib/auth/require-role": { AuthError: RuntimeAuthError },
  });
  const dependencies = {
    "next/server": {
      NextResponse: {
        json: (body: unknown, init?: { status?: number }): JsonResult => ({
          body,
          status: init?.status ?? 200,
        }),
      },
    },
    "@/lib/auth/require-role": {
      AuthError: RuntimeAuthError,
      requireAdmin,
      requireRole,
    },
    "@/lib/db": { db },
    "@/lib/errors": {
      actionErrorMessage: () => {
        throw new Error("Approval test must not execute the schedule error handler");
      },
    },
    "@/lib/promo/approve-application": core,
    "@/lib/promo/scope": scope,
    zod: { z },
  };
  const route = loadTypeScriptModule(ROUTE_PATH, dependencies);
  const actions = loadTypeScriptModule(ACTION_PATH, dependencies);

  return {
    events,
    fake,
    post: route.POST as RoutePost,
    approveAction: actions.approvePromoApplication as ApprovalAction,
  };
}

test("route, action, and page ASTs call the shared execution paths", () => {
  const routeCalls = functionCalls(ROUTE_PATH, "POST");
  const actionCalls = functionCalls(ACTION_PATH, "approvePromoApplication");
  const rejectCalls = functionCalls(PAGE_PATH, "submitReject");

  expect(routeCalls.filter((call) => call === "requireAdmin")).toHaveLength(1);
  expect(routeCalls.filter((call) => call === "approvePromoApplicationCore")).toHaveLength(1);
  expect(routeCalls.filter((call) => call === "db.$transaction")).toHaveLength(1);
  expect(actionCalls.filter((call) => call === "requireAdmin")).toHaveLength(1);
  expect(actionCalls.filter((call) => call === "approvePromoApplicationCore")).toHaveLength(1);
  expect(actionCalls.filter((call) => call === "db.$transaction")).toHaveLength(1);
  expect(rejectCalls.filter((call) => call === "handleSuccessfulPromoRejection")).toHaveLength(1);
});

test("route executes auth then the real transactional core", async () => {
  const seam = makeExecutionSeam();

  const response = await seam.post({
    json: async () => ({ applicationId: "application-1" }),
  });

  expect(response).toEqual({ body: { success: true }, status: 200 });
  expect(seam.events).toEqual(["auth", "transaction"]);
  expect(seam.fake.playerUpdates).toHaveLength(1);
});

test("route rejects every non-string or empty application ID with 400 before transaction", async () => {
  const invalidIds = [undefined, null, "", "   ", 123, {}, []];

  for (const applicationId of invalidIds) {
    const seam = makeExecutionSeam();
    const response = await seam.post({ json: async () => ({ applicationId }) });

    expect(response).toEqual({
      body: { error: "applicationId is required" },
      status: 400,
    });
    expect(seam.events).toEqual(["auth"]);
    expect(seam.fake.playerUpdates).toHaveLength(0);
  }
});

test("route rejects null, array, and invalid JSON bodies with 400 before transaction", async () => {
  const invalidBodies: Array<() => Promise<unknown>> = [
    async () => null,
    async () => [],
    async () => {
      throw new SyntaxError("invalid JSON detail must not escape");
    },
  ];

  for (const json of invalidBodies) {
    const seam = makeExecutionSeam();
    const response = await seam.post({ json });

    expect(response).toEqual({
      body: { error: "applicationId is required" },
      status: 400,
    });
    expect(seam.events).toEqual(["auth"]);
    expect(seam.fake.playerUpdates).toHaveLength(0);
  }
});

test("route maps not-found, conflict, auth, and unexpected failures without leaks", async () => {
  const missing = makeExecutionSeam({ exists: false });
  expect(await missing.post({ json: async () => ({ applicationId: "missing" }) })).toEqual({
    body: { error: "申込が見つかりません" },
    status: 404,
  });

  const conflict = makeExecutionSeam({ initialStatus: "approved" });
  expect(await conflict.post({ json: async () => ({ applicationId: "processed" }) })).toEqual({
    body: { error: "この申込はすでに処理されています" },
    status: 409,
  });
  expect(conflict.fake.playerUpdates).toHaveLength(0);

  for (const statusCode of [401, 403]) {
    const auth = makeExecutionSeam({
      authError: new RuntimeAuthError(`safe auth ${statusCode}`, statusCode),
    });
    expect(await auth.post({ json: async () => ({ applicationId: "application-1" }) })).toEqual({
      body: { error: `safe auth ${statusCode}` },
      status: statusCode,
    });
    expect(auth.events).toEqual(["auth"]);
  }

  const unexpected = makeExecutionSeam({
    databaseError: new Error("private database detail"),
  });
  expect(await unexpected.post({
    json: async () => ({ applicationId: "application-1" }),
  })).toEqual({
    body: { error: "承認処理に失敗しました" },
    status: 500,
  });
});

test("Server Action executes auth then core and returns only safe outcomes", async () => {
  const success = makeExecutionSeam();
  expect(await success.approveAction("application-1")).toEqual({
    success: true,
    data: undefined,
  });
  expect(success.events).toEqual(["auth", "transaction"]);
  expect(success.fake.playerUpdates).toHaveLength(1);

  const missing = makeExecutionSeam({ exists: false });
  expect(await missing.approveAction("missing")).toEqual({
    success: false,
    error: "申込が見つかりません",
  });

  const conflict = makeExecutionSeam({ initialStatus: "rejected" });
  expect(await conflict.approveAction("processed")).toEqual({
    success: false,
    error: "この申込はすでに処理されています",
  });
  expect(conflict.fake.playerUpdates).toHaveLength(0);

  for (const statusCode of [401, 403]) {
    const auth = makeExecutionSeam({
      authError: new RuntimeAuthError(`safe auth ${statusCode}`, statusCode),
    });
    expect(await auth.approveAction("application-1")).toEqual({
      success: false,
      error: `safe auth ${statusCode}`,
    });
    expect(auth.events).toEqual(["auth"]);
  }

  const unexpected = makeExecutionSeam({
    databaseError: new Error("private database detail"),
  });
  expect(await unexpected.approveAction("application-1")).toEqual({
    success: false,
    error: "承認処理に失敗しました",
  });
});
