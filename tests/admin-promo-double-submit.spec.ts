import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const CLIENT_HELPER_PATH = "src/lib/admin/promo-approval-single-flight.ts";
const SERVER_CORE_PATH = "src/lib/promo/approve-application.ts";
const COMMUNICATION_ERROR = "通信に失敗しました。もう一度お試しください。";

type LoadedModule = Record<string, unknown>;

function loadTypeScriptModule(relativePath: string): LoadedModule {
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
  const evaluate = new Function("exports", "module", output);
  evaluate(module.exports, module);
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
});

type ApprovalTransaction = {
  promoApplication: {
    findUnique: (args: unknown) => Promise<{ playerId: string } | null>;
    updateMany: (args: unknown) => Promise<{ count: number }>;
  };
  player: {
    update: (args: unknown) => Promise<unknown>;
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
} = {}) {
  const application = options.exists === false
    ? null
    : { playerId: "player-1", status: options.initialStatus ?? "pending" };
  const findQueries: unknown[] = [];
  const updateQueries: unknown[] = [];
  const playerUpdates: unknown[] = [];
  let status = application?.status;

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
      update: async (args) => {
        playerUpdates.push(args);
        return {};
      },
    },
  };
  const runInTransaction = async <T>(operation: (tx: ApprovalTransaction) => Promise<T>) =>
    operation(transaction);

  return { findQueries, updateQueries, playerUpdates, runInTransaction };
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
        where: { id: "player-1" },
        data: { registrationStage: "tier2_approved" },
      },
    ]);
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

test("API, Server Action, and client page wire the common invariants without a database", () => {
  const routeSource = readFileSync(
    path.resolve(process.cwd(), "src/app/api/promo/approve/route.ts"),
    "utf8",
  );
  const actionSource = readFileSync(
    path.resolve(process.cwd(), "src/lib/actions/promo-applications.ts"),
    "utf8",
  );
  const pageSource = readFileSync(
    path.resolve(process.cwd(), "src/app/(admin)/admin/promo-applications/page.tsx"),
    "utf8",
  );

  expect(routeSource).toContain("approvePromoApplicationCore");
  expect(routeSource).toContain("PromoApplicationNotFoundError");
  expect(routeSource).toContain("PromoApplicationAlreadyProcessedError");
  expect(routeSource).toContain("error.statusCode");
  expect(routeSource).toContain("status: 404");
  expect(routeSource).toContain("status: 409");
  expect(routeSource).toContain("status: 500");
  expect(routeSource).toContain('error: "承認処理に失敗しました"');
  expect(actionSource).toContain("approvePromoApplicationCore");
  expect(actionSource).toContain("PromoApplicationNotFoundError");
  expect(actionSource).toContain("PromoApplicationAlreadyProcessedError");
  expect(pageSource).toContain("createPromoApprovalSingleFlight");
  expect(pageSource).toContain("approvalController.isInFlight(row.id)");
  expect(pageSource).toContain('isApproving ? "承認中..." : "承認"');
});
