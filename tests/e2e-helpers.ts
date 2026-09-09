import type { Page } from "@playwright/test"
import { Client, type QueryResultRow } from "pg"

import {
  E2E_DATABASE_URL,
  E2E_QA_PASSWORD,
  E2E_QA_RUN_ID,
} from "../scripts/e2e-test-environment"
import { buildQaEntityIds, parseDatabaseIdentity, qaEmail } from "../scripts/qa-db-guard"

export const E2E_IDS = buildQaEntityIds(E2E_QA_RUN_ID)
const KNOWN_BLOCKED_EXTERNAL_HOSTS = new Set([
  "fonts.googleapis.com",
  "fonts.gstatic.com",
])

export type ExternalNetworkGuard = {
  attemptedHosts: string[]
  supabaseHosts: string[]
  unexpectedHosts: string[]
}

export function e2eEmail(entityId: string): string {
  return qaEmail(entityId)
}

export async function queryE2eDatabase<Row extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const identity = parseDatabaseIdentity(E2E_DATABASE_URL)
  if (
    identity.hostname !== "127.0.0.1" ||
    identity.port !== "5433" ||
    identity.databaseName !== "poker_rakeback_test"
  ) {
    throw new Error("E2E query refused a non-isolated database")
  }
  const client = new Client({
    host: "127.0.0.1",
    port: 5433,
    database: "poker_rakeback_test",
    user: "poker",
    password: "poker_dev",
  })
  await client.connect()
  try {
    return (await client.query<Row>(text, values)).rows
  } finally {
    await client.end()
  }
}

export async function disableDevelopmentReloads(page: Page): Promise<void> {
  // Production has no HMR. The dev server can otherwise reload WebKit while
  // compiling the post-login route and cancel an already successful login.
  // Intercept only the development socket; auth/API requests remain real.
  await page.routeWebSocket(/\/_next\/webpack-hmr(?:\?|$)/, () => {})
}

export async function loginAsQaUser(page: Page, email: string): Promise<void> {
  await disableDevelopmentReloads(page)
  await page.context().clearCookies()
  await page.goto("/login")
  await page.getByLabel(/メールアドレス|email/i).fill(email)
  await page.getByLabel(/パスワード|password/i).fill(E2E_QA_PASSWORD)
  await page.getByRole("button", { name: /^(ログイン|log in)$/i }).click()
}

export async function blockExternalBrowserRequests(page: Page): Promise<ExternalNetworkGuard> {
  const attemptedHosts: string[] = []
  const supabaseHosts: string[] = []
  const unexpectedHosts: string[] = []
  await page.route(/^https?:\/\//, async (route) => {
    const requestUrl = new URL(route.request().url())
    if (requestUrl.hostname === "127.0.0.1" || requestUrl.hostname === "localhost") {
      await route.continue()
      return
    }
    attemptedHosts.push(requestUrl.hostname)
    if (
      requestUrl.hostname === "supabase.co" ||
      requestUrl.hostname.endsWith(".supabase.co") ||
      requestUrl.hostname.endsWith(".supabase.com")
    ) {
      supabaseHosts.push(requestUrl.hostname)
    }
    if (!KNOWN_BLOCKED_EXTERNAL_HOSTS.has(requestUrl.hostname)) {
      unexpectedHosts.push(requestUrl.hostname)
    }
    await route.abort("blockedbyclient")
  })
  return { attemptedHosts, supabaseHosts, unexpectedHosts }
}
