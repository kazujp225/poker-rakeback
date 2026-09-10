import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({ user: {} as Record<string, unknown> }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: state.user })) }))
import { db, disconnectDatabase } from '@/lib/db'
import { createExchangeRate, updateExchangeRate } from './exchange-rates'

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
let countryId: string
let adminId: string

describe.skipIf(!databaseUrl)('実PostgreSQLで換算レートの切り替え', () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== '127.0.0.1' || url.port !== '5433' || url.username !== 'poker' || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error('Dedicated local backend database required')
    vi.stubEnv('DATABASE_URL', databaseUrl!)
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: 'poker', port: 5432 })
    const admin = await db.admin.create({ data: { email: `fx-${randomUUID()}@example.invalid`, name: 'QA FX', passwordHash: 'not-used-by-auth-mock' } })
    adminId = admin.id
    // Reserve a code only for this suite; remove only the rows owned by this fixture.
    const country = await db.country.create({ data: { code: 'QX', name: `QA FX ${randomUUID()}`, timezone: 'Asia/Tokyo', currencyCode: 'JPY' } })
    countryId = country.id
  })
  beforeEach(async () => {
    state.user = { id: adminId, role: 'admin' }
    await db.exchangeRate.deleteMany({ where: { countryId } })
    await db.country.update({ where: { id: countryId }, data: { status: 'active' } })
  })
  afterAll(async () => {
    if (countryId) {
      await db.exchangeRate.deleteMany({ where: { countryId } })
      await db.country.delete({ where: { id: countryId } })
    }
    if (adminId) await db.admin.delete({ where: { id: adminId } })
    await disconnectDatabase()
    vi.unstubAllEnvs()
  })

  const input = (pointsPerCurrencyUnit = 1.5) => ({ countryId, currencyCode: 'JPY', pointsPerCurrencyUnit, effectiveFrom: new Date(Date.now() - 1000).toISOString() })
  const seedRate = () => db.exchangeRate.create({ data: { ...input(1), effectiveFrom: new Date(Date.now() - 86400_000), createdByAdminId: adminId } })

  test('通常の変更は旧終了と新開始が一致し、現行レートを1件に保つ', async () => {
    const old = await seedRate()
    const result = await createExchangeRate(input())
    expect(result.success).toBe(true)
    const rows = await db.exchangeRate.findMany({ where: { countryId }, orderBy: [{ effectiveFrom: 'asc' }, { effectiveTo: { sort: 'asc', nulls: 'last' } }] })
    expect(rows).toHaveLength(2)
    expect(rows[0].id).toBe(old.id)
    expect(rows[0].effectiveTo).toEqual(rows[1].effectiveFrom)
    expect(rows[1].effectiveTo).toBeNull()
    expect(Number(rows[1].pointsPerCurrencyUnit)).toBe(1.5)
  })

  test('同時設定は両方の履歴を残し、期間に重複や空白がない', async () => {
    await seedRate()
    const results = await Promise.all([createExchangeRate(input(2)), createExchangeRate(input(3))])
    expect(results.every(result => result.success)).toBe(true)
    const rows = await db.exchangeRate.findMany({ where: { countryId }, orderBy: [{ effectiveFrom: 'asc' }, { effectiveTo: { sort: 'asc', nulls: 'last' } }] })
    expect(rows).toHaveLength(3)
    expect(rows.filter(row => row.effectiveTo === null)).toHaveLength(1)
    expect(rows[0].effectiveTo).toEqual(rows[1].effectiveFrom)
    expect(rows[1].effectiveTo).toEqual(rows[2].effectiveFrom)
    expect(rows.slice(1).map(row => Number(row.pointsPerCurrencyUnit)).sort()).toEqual([2, 3])
  })

  test('初回設定が同時でも国単位で直列化する', async () => {
    const results = await Promise.all([createExchangeRate(input(2)), createExchangeRate(input(3))])
    expect(results.every(result => result.success)).toBe(true)
    const rows = await db.exchangeRate.findMany({ where: { countryId } })
    expect(rows).toHaveLength(2)
    const current = rows.find(row => row.effectiveTo === null)!
    const old = rows.find(row => row.effectiveTo !== null)!
    expect(old.effectiveTo).toEqual(current.effectiveFrom)
  })

  test('既存の未来レートを破壊せず、即時変更を明示的に拒否する', async () => {
    const future = await db.exchangeRate.create({ data: { ...input(2), effectiveFrom: new Date(Date.now() + 86400_000), createdByAdminId: adminId } })
    expect(await createExchangeRate(input())).toMatchObject({ success: false, error: '未来の換算レートが登録されているため、即時設定できません' })
    expect(await db.exchangeRate.findMany({ where: { countryId } })).toEqual([future])
  })

  test('切り替え時刻は実際の国行ロック待ちの後に決める', async () => {
    await seedRate()
    const blocker = new Client({ connectionString: databaseUrl })
    await blocker.connect()
    let pending: ReturnType<typeof createExchangeRate> | undefined
    try {
      await blocker.query('BEGIN')
      await blocker.query('SELECT id FROM countries WHERE id=$1 FOR UPDATE', [countryId])
      vi.useFakeTimers({ toFake: ['Date'] })
      const resumedAt = new Date(Date.now() + 5000)
      pending = createExchangeRate(input())
      void pending.catch(() => undefined)
      let waiting = false
      for (let i = 0; i < 100; i++) {
        await blocker.query('SELECT pg_stat_clear_snapshot()')
        const result = await blocker.query<{ waiting: boolean }>('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting')
        if (result.rows[0].waiting) { waiting = true; break }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      expect(waiting).toBe(true)
      vi.setSystemTime(resumedAt)
      await blocker.query('COMMIT')
      expect((await pending).success).toBe(true)
      const rows = await db.exchangeRate.findMany({ where: { countryId }, orderBy: { effectiveFrom: 'asc' } })
      expect(rows[0].effectiveTo).toEqual(resumedAt)
      expect(rows[1].effectiveFrom).toEqual(resumedAt)
    } finally {
      try {
        await blocker.query('ROLLBACK')
        await pending?.catch(() => undefined)
      } finally {
        vi.useRealTimers()
        await blocker.end()
      }
    }
  })

  test.each([0.000000001, 0, -1, Infinity, NaN, 10_000_000_000, 1.123456789])('保存できないレート%sを拒否する', async value => {
    expect((await createExchangeRate(input(value))).success).toBe(false)
    expect(await db.exchangeRate.count({ where: { countryId } })).toBe(0)
  })

  test('入力拒否時は旧レートも閉じない', async () => {
    const old = await seedRate()
    expect((await createExchangeRate(input(0.000000001))).success).toBe(false)
    const rows = await db.exchangeRate.findMany({ where: { countryId } })
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(old.id)
    expect(rows[0].effectiveTo).toBeNull()
  })

  test.each([0.00000001, 1.12345678, 9_999_999_999])('保存可能なレート%sを丸めず保持する', async value => {
    expect((await createExchangeRate(input(value))).success).toBe(true)
    const row = await db.exchangeRate.findFirstOrThrow({ where: { countryId } })
    expect(Number(row.pointsPerCurrencyUnit)).toBe(value)
  })

  test('廃止された国へ設定しない', async () => {
    await db.country.update({ where: { id: countryId }, data: { status: 'archived' } })
    expect((await createExchangeRate(input())).success).toBe(false)
    expect(await db.exchangeRate.count({ where: { countryId } })).toBe(0)
  })

  test('国の通貨と一致しない設定を拒否する', async () => {
    expect((await createExchangeRate({ ...input(), currencyCode: 'PHP' })).success).toBe(false)
    expect(await db.exchangeRate.count({ where: { countryId } })).toBe(0)
  })

  test('プレイヤーによる作成はDB更新前に拒否する', async () => {
    state.user = { id: 'not-an-admin', role: 'player' }
    await expect(createExchangeRate(input())).rejects.toThrow('この操作の権限がありません')
    expect(await db.exchangeRate.count({ where: { countryId } })).toBe(0)
  })

  test('既存レートの編集も小数を丸めず、保存可能な値は更新できる', async () => {
    const old = await seedRate()
    expect((await updateExchangeRate(old.id, { pointsPerCurrencyUnit: 0.000000001 })).success).toBe(false)
    expect(Number((await db.exchangeRate.findUniqueOrThrow({ where: { id: old.id } })).pointsPerCurrencyUnit)).toBe(1)
    expect((await updateExchangeRate(old.id, { pointsPerCurrencyUnit: 1.12345678 })).success).toBe(true)
    expect(Number((await db.exchangeRate.findUniqueOrThrow({ where: { id: old.id } })).pointsPerCurrencyUnit)).toBe(1.12345678)
  })
})
