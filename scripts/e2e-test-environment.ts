import os from "node:os"
import path from "node:path"

import { computeDatabaseFingerprint } from "./qa-db-guard"

export const E2E_DATABASE_URL =
  "postgresql://poker:poker_dev@127.0.0.1:5433/poker_rakeback_test?schema=public"
export const E2E_LOCAL_ADMIN_DATABASE_URL =
  "postgresql://poker:poker_dev@127.0.0.1:5433/poker_rakeback?schema=public"
// ポート3000を別プロセスが使っている環境向けに E2E_PORT で上書きできる（既定 3000）。
// AUTH_URL も同じ値から派生するので、canonical origin の照合はそのまま成立する。
export const E2E_PORT = process.env.E2E_PORT?.trim() || "3000"
const E2E_PORT_NUMBER = Number(E2E_PORT)
if (!/^\d+$/.test(E2E_PORT) || E2E_PORT_NUMBER < 1024 || E2E_PORT_NUMBER > 65535) {
  throw new Error("E2E_PORT must be a port number between 1024 and 65535")
}
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`
export const E2E_QA_RUN_ID = "m03smoke"
export const E2E_QA_ROOM_ID = "qa-e2e-room"
export const E2E_QA_PASSWORD = "m03-isolated-qa-password"
export const E2E_QA_MANIFEST_PATH = path.join(
  os.tmpdir(),
  "poker-rakeback-m03-qa-manifest.json",
)

const PASSTHROUGH_KEYS = [
  "PATH",
  "HOME",
  "TMPDIR",
  "TMP",
  "TEMP",
  "CI",
  "TERM",
  "LANG",
  "LC_ALL",
  "SHELL",
] as const

export function createIsolatedE2eEnvironment(
  source: Readonly<Record<string, string | undefined>> = process.env,
  dotenvKeys: readonly string[] = [],
): Record<string, string> {
  const environment: Record<string, string> = {}

  for (const key of PASSTHROUGH_KEYS) {
    const value = source[key]
    if (value !== undefined) environment[key] = value
  }
  for (const key of dotenvKeys) environment[key] = ""

  const isolated: Record<string, string> = {
    ...environment,
    NODE_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    // 隔離環境は env を総入れ替えするため、子プロセスが同じポートを導出できるよう明示的に渡す。
    E2E_PORT,
    DATABASE_URL: E2E_DATABASE_URL,
    DIRECT_DATABASE_URL: E2E_DATABASE_URL,
    AUTH_URL: E2E_BASE_URL,
    NEXTAUTH_URL: "",
    AUTH_SECRET: "m03-isolated-e2e-auth-secret-000001",
    NEXTAUTH_SECRET: "",
    ALLOW_DEMO_AUTH: "true",
    NEXT_PUBLIC_SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    HTTP_PROXY: "",
    HTTPS_PROXY: "",
    ALL_PROXY: "",
    NO_PROXY: "127.0.0.1,localhost,::1",
    QA_RUN_ID: E2E_QA_RUN_ID,
    QA_DB_FINGERPRINT: computeDatabaseFingerprint(E2E_DATABASE_URL),
    QA_MANIFEST_PATH: E2E_QA_MANIFEST_PATH,
    QA_ROOM_ID: E2E_QA_ROOM_ID,
    QA_SEED_PASSWORD: E2E_QA_PASSWORD,
  }
  if (source.E2E_DATABASE_READY === "1") isolated.E2E_DATABASE_READY = "1"
  return isolated
}
