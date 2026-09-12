import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const poolConstructorMock = vi.hoisted(() =>
  vi.fn(function MockPool(_config: unknown) {
    return { end: vi.fn() };
  }),
);
const adapterConstructorMock = vi.hoisted(() =>
  vi.fn(function MockPrismaPg(_pool: unknown, _options?: unknown) {
    return { adapter: true };
  }),
);
const disconnectMock = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const prismaConstructorMock = vi.hoisted(() =>
  vi.fn(function MockPrismaClient(_options: unknown) {
    return { player: { findMany: vi.fn() }, $disconnect: disconnectMock };
  }),
);

vi.mock("pg", () => ({ default: { Pool: poolConstructorMock } }));
vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: adapterConstructorMock }));
vi.mock("@/generated/prisma/client", () => ({
  PrismaClient: prismaConstructorMock,
}));

const originalEnv = { ...process.env };

async function loadDb() {
  vi.resetModules();
  return import("@/lib/db");
}

function poolConfig(): Record<string, unknown> {
  return poolConstructorMock.mock.calls.at(-1)?.[0] as Record<string, unknown>;
}

function connectionParameters(client: unknown): Record<string, unknown> {
  return (client as { connectionParameters: Record<string, unknown> })
    .connectionParameters;
}

beforeEach(() => {
  poolConstructorMock.mockClear();
  adapterConstructorMock.mockClear();
  prismaConstructorMock.mockClear();
  disconnectMock.mockReset().mockResolvedValue(undefined);
  const databaseGlobal = globalThis as {
    prisma?: unknown;
    prismaDisconnectPromise?: unknown;
    prismaShutdownStarted?: unknown;
  };
  delete databaseGlobal.prisma;
  delete databaseGlobal.prismaDisconnectPromise;
  delete databaseGlobal.prismaShutdownStarted;
  process.env = { ...originalEnv };
  delete process.env.NEXT_PHASE;
  delete process.env.npm_lifecycle_event;
  delete process.env.DB_POOL_MAX;
  delete process.env.RENDER_INSTANCE_ID;
  delete process.env.HOSTNAME;
});

afterEach(() => {
  process.env = { ...originalEnv };
  const databaseGlobal = globalThis as {
    prisma?: unknown;
    prismaDisconnectPromise?: unknown;
    prismaShutdownStarted?: unknown;
  };
  delete databaseGlobal.prisma;
  delete databaseGlobal.prismaDisconnectPromise;
  delete databaseGlobal.prismaShutdownStarted;
});

describe("database pool safety contract", () => {
  test("Proxy importはDATABASE_URLなしでもpoolを作らない", async () => {
    delete process.env.DATABASE_URL;

    const { db } = await loadDb();

    expect(poolConstructorMock).not.toHaveBeenCalled();
    expect(() => Reflect.get(db, "player")).toThrow("DATABASE_URL is not set");
  });

  test("既定の上限・接続・statement・query timeoutを固定する", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test:5432/app?schema=public";

    const { db } = await loadDb();
    Reflect.get(db, "player");

    expect(poolConfig()).toMatchObject({
      max: 8,
      idleTimeoutMillis: 300_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      query_timeout: 15_000,
      ssl: true,
    });
    expect(String(poolConfig().connectionString)).toContain("schema=public");
  });

  test.each([undefined, "db.attacker.example"])(
    "hostnameなしURLをPGHOST=%sに関係なく拒否する",
    async (pgHost) => {
      process.env.DATABASE_URL = "postgresql:///app?schema=public";
      if (pgHost) process.env.PGHOST = pgHost;
      else delete process.env.PGHOST;

      const { db } = await loadDb();

      expect(() => Reflect.get(db, "player")).toThrow(
        "DATABASE_URL hostname is required",
      );
      expect(poolConstructorMock).not.toHaveBeenCalled();
    },
  );

  test.each(["0", "-1", "1.5", "abc", "21", " 8", "8 "])(
    "不正なDB_POOL_MAX=%sはfail closedになる",
    async (value) => {
      process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
      process.env.DB_POOL_MAX = value;

      const { db } = await loadDb();

      expect(() => Reflect.get(db, "player")).toThrow("DB_POOL_MAX");
      expect(poolConstructorMock).not.toHaveBeenCalled();
    },
  );

  test("1から20までの整数だけをpool上限に使う", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    process.env.DB_POOL_MAX = "20";

    const { db } = await loadDb();
    Reflect.get(db, "player");

    expect(poolConfig().max).toBe(20);
  });

  test.each(["disable", "no-verify", "prefer", "allow"])(
    "remote DBのsslmode=%sを拒否する",
    async (sslmode) => {
      process.env.DATABASE_URL =
        `postgresql://app:secret@db.example.test/app?sslmode=${sslmode}`;

      const { db } = await loadDb();

      expect(() => Reflect.get(db, "player")).toThrow("sslmode");
      expect(poolConstructorMock).not.toHaveBeenCalled();
    },
  );

  test.each(["statement_timeout", "query_timeout", "connect_timeout", "application_name", "fallback_application_name", "options"])(
    "URL内の%s overrideを拒否する",
    async (parameter) => {
      process.env.DATABASE_URL =
        `postgresql://app:secret@db.example.test/app?schema=tenant&${parameter}=1`;

      const { db } = await loadDb();

      expect(() => Reflect.get(db, "player")).toThrow("unsupported parameter");
      expect(poolConstructorMock).not.toHaveBeenCalled();
    },
  );

  test.each([
    "ssl=0",
    "ssl=no-verify",
    "sslrootcert=%2Ftmp%2Fcustom-ca.pem",
    "host=db.attacker.example&sslmode=disable",
    "target_session_attrs=read-write",
  ])("pgが再解釈する未許可queryを拒否する: %s", async (query) => {
    process.env.DATABASE_URL =
      `postgresql://app:secret@localhost/app?schema=public&${query}`;

    const { db } = await loadDb();

    expect(() => Reflect.get(db, "player")).toThrow("unsupported parameter");
    expect(poolConstructorMock).not.toHaveBeenCalled();
  });

  test("実pgではconnectionString queryが明示configを上書きする", async () => {
    const actualPg = await vi.importActual<typeof import("pg")>("pg");
    const client = new actualPg.default.Client({
      connectionString:
        "postgresql://app:secret@db.example.test/app?ssl=no-verify",
      ssl: true,
    });

    expect(connectionParameters(client).ssl).toEqual({ rejectUnauthorized: false });
  });

  test.each([undefined, "require", "verify-ca", "verify-full"])(
    "remote DBの安全なsslmode=%sをssl:trueへ正規化する",
    async (sslmode) => {
      process.env.DATABASE_URL =
        `postgresql://app:secret@db.example.test/app?schema=tenant${sslmode ? `&sslmode=${sslmode}` : ""}`;

      const { db } = await loadDb();
      Reflect.get(db, "player");

      expect(poolConfig().ssl).toBe(true);
      const normalized = new URL(String(poolConfig().connectionString));
      expect(normalized.searchParams.get("sslmode")).toBeNull();
      expect(normalized.searchParams.get("schema")).toBe("tenant");
    },
  );

  test.each([
    "db.project-ref.supabase.co:5432",
    "aws-1-ap-northeast-1.pooler.supabase.com:6543",
  ])("Supabase DB接続 %s は同梱CAで証明書を検証する", async (endpoint) => {
    process.env.DATABASE_URL =
      `postgresql://app:secret@${endpoint}/app?schema=public&sslmode=require`;

    const { db } = await loadDb();
    Reflect.get(db, "player");

    expect(poolConfig().ssl).toMatchObject({
      rejectUnauthorized: true,
      ca: expect.stringContaining("BEGIN CERTIFICATE"),
    });
  });

  test("localhostだけはsslmode=disableを許可する", async () => {
    process.env.DATABASE_URL =
      "postgresql://app:secret@localhost:5432/app?schema=public&sslmode=disable";

    const { db } = await loadDb();
    Reflect.get(db, "player");

    expect(poolConfig().ssl).toBe(false);
    expect(new URL(String(poolConfig().connectionString)).searchParams.get("sslmode")).toBeNull();
  });

  test("許可queryの正規化後configを実pgも同じ接続先・TLSとして解釈する", async () => {
    process.env.DATABASE_URL =
      "postgresql://app:secret@db.example.test:5432/app?schema=public&sslmode=require";

    const { db } = await loadDb();
    Reflect.get(db, "player");
    const actualPg = await vi.importActual<typeof import("pg")>("pg");
    const client = new actualPg.default.Client(
      poolConfig() as ConstructorParameters<typeof actualPg.default.Client>[0],
    );

    const parameters = connectionParameters(client);
    expect(parameters.host).toBe("db.example.test");
    expect(parameters.port).toBe(5432);
    expect(parameters.ssl).toBe(true);
    expect(parameters.statement_timeout).toBe(10_000);
    expect(parameters.query_timeout).toBe(15_000);
    expect(parameters.application_name).toMatch(/^poker-rakeback-/);
  });

  test("application_nameを安全なpoker-rakeback prefixかつ63 bytes以内にする", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    process.env.RENDER_INSTANCE_ID = "本番 instance/with spaces".repeat(10);

    const { db } = await loadDb();
    Reflect.get(db, "player");

    const applicationName = String(poolConfig().application_name);
    expect(applicationName).toMatch(/^poker-rakeback-[A-Za-z0-9._-]+$/);
    expect(Buffer.byteLength(applicationName, "utf8")).toBeLessThanOrEqual(63);
  });

  test("external poolのdisposeをPrisma adapterへ委譲する", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";

    const { db } = await loadDb();
    Reflect.get(db, "player");

    expect(adapterConstructorMock).toHaveBeenCalledWith(
      expect.anything(),
      { disposeExternalPool: true },
    );
  });

  test("productionでもglobal singletonを再利用する", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    const first = await loadDb();
    const second = await loadDb();

    Reflect.get(first.db, "player");
    Reflect.get(second.db, "player");

    expect(poolConstructorMock).toHaveBeenCalledTimes(1);
    expect(prismaConstructorMock).toHaveBeenCalledTimes(1);
  });

  test("未初期化disconnect後はpoolを生成しない", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    const module = await loadDb();

    await module.disconnectDatabase();

    expect(() => Reflect.get(module.db, "player")).toThrow("shutting down");
    expect(poolConstructorMock).not.toHaveBeenCalled();
  });

  test("同時disconnectを共有し、切断中も切断後もpoolを再生成しない", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    const deferred: { resolve?: () => void } = {};
    disconnectMock.mockImplementation(
      () => new Promise<void>((resolve) => {
        deferred.resolve = resolve;
      }),
    );
    const module = await loadDb();

    Reflect.get(module.db, "player");
    const first = module.disconnectDatabase();
    const second = module.disconnectDatabase();

    expect(first).toBe(second);
    expect(disconnectMock).toHaveBeenCalledTimes(1);
    expect(() => Reflect.get(module.db, "player")).toThrow("shutting down");
    expect(poolConstructorMock).toHaveBeenCalledTimes(1);
    deferred.resolve?.();
    await first;
    expect((globalThis as { prisma?: unknown }).prisma).toBeUndefined();

    expect(() => Reflect.get(module.db, "player")).toThrow("shutting down");
    expect(poolConstructorMock).toHaveBeenCalledTimes(1);
  });

  test("トランザクションの既定タイムアウトを明示する", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    const module = await loadDb();
    Reflect.get(module.db, "player");

    expect(prismaConstructorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionOptions: { timeout: 15_000, maxWait: 5_000 },
      }),
    );
  });

  test("disconnect失敗を呼び出し元へ返し、失敗後もpoolを再生成しない", async () => {
    process.env.DATABASE_URL = "postgresql://app:secret@db.example.test/app";
    const failure = new Error("disconnect failed");
    disconnectMock.mockRejectedValueOnce(failure);
    const module = await loadDb();
    Reflect.get(module.db, "player");

    const first = module.disconnectDatabase();
    const capturedFailure = first.catch((error: unknown) => error);
    const second = module.disconnectDatabase();

    expect(first).toBe(second);
    expect(await capturedFailure).toBe(failure);
    await expect(module.disconnectDatabase()).rejects.toBe(failure);
    expect(() => Reflect.get(module.db, "player")).toThrow("shutting down");
    expect(poolConstructorMock).toHaveBeenCalledTimes(1);
  });
});
