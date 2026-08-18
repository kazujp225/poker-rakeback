import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getSslConfig(connectionString: string) {
  try {
    const { hostname, searchParams } = new URL(connectionString);
    const sslMode = searchParams.get("sslmode");
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(hostname);

    if (sslMode === "disable" || (isLocal && !sslMode)) {
      return false;
    }
  } catch {
    // PostgreSQL will provide the actionable connection-string error.
  }

  return { rejectUnauthorized: false };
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
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 10_000,
    ssl: getSslConfig(connectionString),
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error"] : [],
  });
}

let prismaClient = globalForPrisma.prisma;

function getClient(): PrismaClient {
  if (!prismaClient) {
    prismaClient = createClient();

    if (process.env.NODE_ENV !== "production") {
      globalForPrisma.prisma = prismaClient;
    }
  }

  return prismaClient;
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
