import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaDisconnectPromise?: Promise<void>;
  prismaShutdownStarted?: boolean;
};
const MAX_POOL_SIZE = 20;
const ALLOWED_DATABASE_URL_PARAMETERS = new Set(["schema", "sslmode"]);
const LOCAL_DATABASE_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const SAFE_SSL_MODES = new Set(["require", "verify-ca", "verify-full"]);
const UNSAFE_SSL_MODES = new Set(["disable", "no-verify", "prefer", "allow"]);
const SUPABASE_DATABASE_HOST =
  /^(?:db\.[a-z0-9-]+\.supabase\.co|[a-z0-9-]+\.pooler\.supabase\.com)$/i;

function getPoolMax(): number {
  const rawValue = process.env.DB_POOL_MAX ?? "8";
  if (!/^[1-9]\d*$/.test(rawValue)) {
    throw new Error("DB_POOL_MAX must be a positive integer between 1 and 20");
  }

  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value > MAX_POOL_SIZE) {
    throw new Error("DB_POOL_MAX must be a positive integer between 1 and 20");
  }

  return value;
}

function getApplicationName(): string {
  const instanceId =
    process.env.RENDER_INSTANCE_ID || process.env.HOSTNAME || String(process.pid);
  const safeInstanceId = instanceId
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "-")
    .replace(/[^A-Za-z0-9._-]/g, "-");

  return `poker-rakeback-${safeInstanceId || process.pid}`.slice(0, 63);
}

type SslConfig = boolean | { rejectUnauthorized: boolean; ca?: string };

function getConnectionConfig(connectionString: string): {
  connectionString: string;
  ssl: SslConfig;
} {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL is invalid");
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL must use the PostgreSQL protocol");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) {
    throw new Error("DATABASE_URL hostname is required");
  }

  for (const parameter of url.searchParams.keys()) {
    if (!ALLOWED_DATABASE_URL_PARAMETERS.has(parameter)) {
      throw new Error("DATABASE_URL contains an unsupported parameter");
    }
  }

  const isLocal = LOCAL_DATABASE_HOSTS.has(hostname);
  const sslMode = url.searchParams.get("sslmode")?.toLowerCase();
  if (
    sslMode &&
    !SAFE_SSL_MODES.has(sslMode) &&
    !UNSAFE_SSL_MODES.has(sslMode)
  ) {
    throw new Error("DATABASE_URL sslmode is not supported");
  }
  if (UNSAFE_SSL_MODES.has(sslMode ?? "") && !(isLocal && sslMode === "disable")) {
    throw new Error("DATABASE_URL sslmode does not verify the remote database");
  }

  url.searchParams.delete("sslmode");

  if (isLocal && (!sslMode || sslMode === "disable")) {
    return { connectionString: url.toString(), ssl: false };
  }

  // 既定は証明書チェーンを厳密に検証する。
  // ただし Supabase の直接接続(db.*.supabase.co)は自己署名のルートを返すため、
  // 厳密検証のままではローカル開発から接続できない（TLSエラーで全画面が空になる）。
  // ローカルの .env.local で DATABASE_ALLOW_SELF_SIGNED=true を明示したときだけ緩める。
  // 本番(RENDER)では無視するので、誤って設定しても検証は外れない。
  const allowSelfSignedChain =
    process.env.DATABASE_ALLOW_SELF_SIGNED === "true" && !process.env.RENDER;

  if (!allowSelfSignedChain && SUPABASE_DATABASE_HOST.test(hostname)) {
    return {
      connectionString: url.toString(),
      ssl: {
        rejectUnauthorized: true,
        ca: readFileSync(
          join(process.cwd(), "config/certs/supabase-prod-ca-2021.crt"),
          "utf8",
        ),
      },
    };
  }

  return {
    connectionString: url.toString(),
    ssl: allowSelfSignedChain ? { rejectUnauthorized: false } : true,
  };
}

function createClient(): PrismaClient {
  const isProductionBuild =
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.npm_lifecycle_event === "build";
  const connectionString =
    process.env.DATABASE_URL ||
    (isProductionBuild
      ? "postgresql://build:build@127.0.0.1:5432/build"
      : undefined);
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  const connectionConfig = getConnectionConfig(connectionString);
  const pool = new pg.Pool({
    connectionString: connectionConfig.connectionString,
    max: getPoolMax(),
    // Render(Oregon) ⇔ Supabase(Tokyo) は新規接続にTLS+SCRAMで300-450ms要する。
    // アイドル切断を5分まで延ばし、TCP keepaliveで経路上のNAT切断も防ぐ。
    idleTimeoutMillis: 300_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    query_timeout: 15_000,
    application_name: getApplicationName(),
    ssl: connectionConfig.ssl,
  });
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  return new PrismaClient({
    adapter,
    // 本番でも失敗の痕跡を残す（台帳破損の原因追跡に必須）。
    log: ["error", "warn"],
    // 既定の5秒では残高再計算を含む承認トランザクションが黙って壊れる。
    transactionOptions: { timeout: 15_000, maxWait: 5_000 },
  });
}

let prismaClient = globalForPrisma.prisma;
let disconnectPromise = globalForPrisma.prismaDisconnectPromise;

function getClient(): PrismaClient {
  if (globalForPrisma.prismaShutdownStarted) {
    throw new Error("Database is shutting down");
  }

  prismaClient ??= globalForPrisma.prisma;
  if (!prismaClient) {
    prismaClient = createClient();
    globalForPrisma.prisma = prismaClient;
  }

  return prismaClient;
}

export function disconnectDatabase(): Promise<void> {
  globalForPrisma.prismaShutdownStarted = true;

  const sharedPromise = globalForPrisma.prismaDisconnectPromise ?? disconnectPromise;
  if (sharedPromise) {
    disconnectPromise = sharedPromise;
    return sharedPromise;
  }

  const client = prismaClient ?? globalForPrisma.prisma;
  if (!client) {
    disconnectPromise = Promise.resolve();
    globalForPrisma.prismaDisconnectPromise = disconnectPromise;
    return disconnectPromise;
  }

  let disconnectResult: Promise<void>;
  try {
    disconnectResult = client.$disconnect();
  } catch (error) {
    disconnectResult = Promise.reject(error);
  }
  disconnectPromise = disconnectResult.finally(() => {
    if (prismaClient === client) prismaClient = undefined;
    if (globalForPrisma.prisma === client) delete globalForPrisma.prisma;
  });
  globalForPrisma.prismaDisconnectPromise = disconnectPromise;
  return disconnectPromise;
}

// Server Action modules are loaded while Next.js prepares routes, including
// pages that never query the database. Defer Prisma initialization until a
// model or client method is actually used so public/mock pages can run without
// DATABASE_URL. DB-backed operations still receive the explicit error above.
export const db = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getClient();
    const value = Reflect.get(client, property, client);

    return typeof value === "function" ? value.bind(client) : value;
  },
});
