import { randomUUID } from "node:crypto"
import pg from "pg"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@/generated/prisma/client"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const bridge = vi.hoisted(() => ({ client: null as unknown as PrismaClient, actorId: "", role: "admin" }))
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get(_target, key) {
  const value = Reflect.get(bridge.client, key)
  return typeof value === "function" ? value.bind(bridge.client) : value
} }) }))
// Only the signed session is supplied; requireAdmin reads the real current account.
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: bridge.actorId, role: bridge.role } })) }))
import { deleteAdmin, suspendAdmin } from "./admin-users"

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
const applicationName = `admin-lifecycle-${randomUUID()}`
let client: PrismaClient
let pool: pg.Pool
let ids: string[] = []
const operations = [{ name: "削除", run: deleteAdmin }, { name: "停止", run: suspendAdmin }]
function asActor(actorId: string, run: typeof deleteAdmin, targetId: string) {
  bridge.actorId = actorId
  return run(targetId)
}
async function waitForBlocked(count: number) {
  await expect.poll(async () => (await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", [applicationName])).rows[0].n, { timeout: 3000 }).toBe(count)
}

describe.skipIf(!databaseUrl)("管理者アカウントの実DB同時削除・停止", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Dedicated local backend database required")
    pool = new pg.Pool({ connectionString: databaseUrl, application_name: applicationName, max: 8 })
    client = new PrismaClient({ adapter: new PrismaPg(pool), transactionOptions: { timeout: 10000, maxWait: 5000 } })
    bridge.client = client
    const [actual] = await client.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 })
  })
  beforeEach(async () => {
    bridge.role = "admin"
    ids = []
    for (let index = 0; index < 3; index++) {
      const id = `admin-lifecycle-${randomUUID()}`
      await client.admin.create({ data: { id, email: `${id}@example.invalid`, name: "QA lifecycle", passwordHash: "unused" } })
      ids.push(id)
    }
  })
  afterEach(async () => { if (ids.length) await client.admin.deleteMany({ where: { id: { in: ids } } }) })
  afterAll(async () => { await client?.$disconnect(); await pool?.end() })

  test.each(operations)("自分自身の$nameを拒否する", async ({ run }) => {
    expect((await asActor(ids[0], run, ids[0])).success).toBe(false)
    expect((await client.admin.findUniqueOrThrow({ where: { id: ids[0] } })).status).toBe("active")
  })
  test.each(operations)("他の管理者の$nameは実行者を有効なまま残す", async ({ run, name }) => {
    expect((await asActor(ids[0], run, ids[1])).success).toBe(true)
    expect((await client.admin.findUniqueOrThrow({ where: { id: ids[0] } })).status).toBe("active")
    const target = await client.admin.findUnique({ where: { id: ids[1] } })
    if (name === "削除") expect(target).toBeNull()
    else expect(target?.status).toBe("suspended")
  })
  for (const first of operations) for (const second of operations) {
    test(`認可後に待機した相互${first.name}/${second.name}は有効な管理者を残す`, async () => {
      await client.admin.delete({ where: { id: ids[2] } })
      const blocker = await pool.connect()
      const pending: ReturnType<typeof deleteAdmin>[] = []
      try {
        await blocker.query("BEGIN")
        await blocker.query('SELECT id FROM admins WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE', [ids.slice(0, 2)])
        pending.push(asActor(ids[0], first.run, ids[1]))
        pending.push(asActor(ids[1], second.run, ids[0]))
        await waitForBlocked(2)
        await blocker.query("COMMIT")
        const results = await Promise.all(pending)
        expect(results.filter(r => r.success)).toHaveLength(1)
        expect(results.filter(r => !r.success)).toEqual([{ success: false, error: "管理者アカウントが無効です" }])
        const remaining = await client.admin.findMany({ where: { id: { in: ids }, status: "active" }, select: { id: true } })
        expect(remaining).toHaveLength(1)
        expect(remaining[0].id).toBe(ids[results.findIndex(r => r.success)])
      } finally {
        await blocker.query("ROLLBACK")
        await Promise.allSettled(pending)
        blocker.release()
      }
    })
  }
  for (const operation of operations) for (const transition of ["delete", "suspend"] as const) {
    test(`${operation.name}のロック待機中に実行者が${transition}されたら対象を変更しない`, async () => {
      const blocker = await pool.connect()
      let pending: ReturnType<typeof deleteAdmin> | undefined
      try {
        await blocker.query("BEGIN")
        await blocker.query('SELECT id FROM admins WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE', [ids.slice(0, 2)])
        pending = asActor(ids[0], operation.run, ids[1])
        await waitForBlocked(1)
        if (transition === "delete") await blocker.query('DELETE FROM admins WHERE id=$1', [ids[0]])
        else await blocker.query("UPDATE admins SET status='suspended' WHERE id=$1", [ids[0]])
        await blocker.query("COMMIT")
        expect(await pending).toEqual({ success: false, error: "管理者アカウントが無効です" })
        expect((await client.admin.findUniqueOrThrow({ where: { id: ids[1] } })).status).toBe("active")
      } finally {
        await blocker.query("ROLLBACK")
        if (pending) await Promise.allSettled([pending])
        blocker.release()
      }
    })
  }
  test("3人の循環削除も全員を削除せず、デッドロックを起こさない", async () => {
    const blocker = await pool.connect()
    const pending: ReturnType<typeof deleteAdmin>[] = []
    try {
      await blocker.query("BEGIN")
      await blocker.query('SELECT id FROM admins WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE', [ids])
      for (let i = 0; i < ids.length; i++) pending.push(asActor(ids[i], deleteAdmin, ids[(i + 1) % ids.length]))
      await waitForBlocked(3)
      await blocker.query("COMMIT")
      const results = await Promise.all(pending)
      expect(results.some(r => r.success)).toBe(true)
      expect(results.some(r => !r.success)).toBe(true)
      for (const result of results.filter(r => !r.success)) expect(result).toEqual({ success: false, error: "管理者アカウントが無効です" })
      expect(await client.admin.count({ where: { id: { in: ids }, status: "active" } })).toBeGreaterThan(0)
    } finally {
      await blocker.query("ROLLBACK")
      await Promise.allSettled(pending)
      blocker.release()
    }
  })
  test.each(["player", "shop_staff"])("%sは管理者を削除できない", async role => {
    bridge.role = role
    await expect(asActor(ids[0], deleteAdmin, ids[1])).rejects.toMatchObject({ statusCode: 403 })
    expect(await client.admin.count({ where: { id: { in: ids }, status: "active" } })).toBe(3)
  })
})
