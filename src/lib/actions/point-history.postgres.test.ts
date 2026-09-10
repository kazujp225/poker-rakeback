import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({ user: {} as Record<string, unknown> }))
vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: state.user })) }))
import { db, disconnectDatabase } from '@/lib/db'
import { getPointHistory } from './points'

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
const suite = describe.skipIf(!databaseUrl)
let playerId: string
let prefix: string
const at = new Date('2026-09-01T12:00:00.000Z')

async function player() {
  const key = `backend-history-${randomUUID()}`
  return db.player.create({ data: { email: `${key}@example.invalid`, screenName: key, realNameAlpha: 'QA PLAYER', passwordHash: 'not-used-by-auth-mock' } })
}

async function entries(count: number, owner = playerId, createdAt = at) {
  const ids = Array.from({ length: count }, (_, index) => `${prefix}-${index.toString().padStart(3, '0')}`)
  await db.pointLedgerEntry.createMany({ data: ids.map((id, index) => ({ id, playerId: owner, entryType: 'grant', pointsDelta: 1, balanceAfter: index + 1, status: 'applied', effectiveAt: createdAt, createdAt })) })
  return ids.reverse()
}

suite('実PostgreSQLでポイント履歴の境界・件数・認可', () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== '127.0.0.1' || url.port !== '5433' || url.username !== 'poker' || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error('Dedicated local backend database required')
    vi.stubEnv('DATABASE_URL', databaseUrl!)
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: 'poker', port: 5432 })
  })
  beforeEach(async () => {
    playerId = (await player()).id
    prefix = `backend-history-row-${randomUUID()}`
    state.user = { id: playerId, role: 'player' }
  })
  // Append-only ledger fixtures remain in the dedicated database.
  afterAll(async () => { await disconnectDatabase(); vi.unstubAllEnvs() })

  test('同時刻の7件を2件ずつ取得しても欠落・重複がなく最後は空になる', async () => {
    const expected = await entries(7)
    const found: string[] = []
    let cursor: string | undefined
    for (let page = 0; page < 5; page++) {
      const rows = await getPointHistory(playerId, { limit: 2, cursor })
      if (page === 4) expect(rows).toEqual([])
      found.push(...rows.map(row => row.id))
      cursor = rows.at(-1)?.id ?? cursor
    }
    expect(found).toEqual(expected)
    expect(new Set(found).size).toBe(7)
  })

  test('既定50件と上限100件でも同時刻の101件を正しい順序で辿れる', async () => {
    const expected = await entries(101)
    expect((await getPointHistory(playerId)).map(row => row.id)).toEqual(expected.slice(0, 50))
    const first = await getPointHistory(playerId, { limit: 100 })
    expect(first.map(row => row.id)).toEqual(expected.slice(0, 100))
    expect((await getPointHistory(playerId, { limit: 100, cursor: first.at(-1)!.id })).map(row => row.id)).toEqual(expected.slice(100))
  })

  test('ページ間に新しい履歴が追加されても既存の続きがずれない', async () => {
    const expected = await entries(4)
    const first = await getPointHistory(playerId, { limit: 2 })
    const newer = await db.pointLedgerEntry.create({ data: { playerId, entryType: 'grant', pointsDelta: 1, balanceAfter: 5, status: 'applied', effectiveAt: new Date(at.getTime() + 1000), createdAt: new Date(at.getTime() + 1000) } })
    const older = await db.pointLedgerEntry.create({ data: { playerId, entryType: 'grant', pointsDelta: 1, balanceAfter: 6, status: 'applied', effectiveAt: new Date(at.getTime() - 1000), createdAt: new Date(at.getTime() - 1000) } })
    const second = await getPointHistory(playerId, { limit: 10, cursor: first.at(-1)!.id })
    expect([...first, ...second].map(row => row.id)).toEqual([...expected, older.id])
    expect((await getPointHistory(playerId, { limit: 1 }))[0].id).toBe(newer.id)
  })

  test.each([0, -1, 1.5, 101, Number.MAX_SAFE_INTEGER, Infinity, NaN])('不正な取得件数%sは拒否する', async limit => {
    await expect(getPointHistory(playerId, { limit })).rejects.toThrow('ポイント履歴の取得条件が不正です')
  })

  test.each(['', 'x'.repeat(201)])('空または過長のカーソルを拒否する', async cursor => {
    await expect(getPointHistory(playerId, { cursor })).rejects.toThrow('ポイント履歴の取得条件が不正です')
  })

  test('日時だけの旧カーソルと存在しないIDは明示的に拒否する', async () => {
    await entries(3)
    for (const cursor of [at.toISOString(), randomUUID()]) {
      await expect(getPointHistory(playerId, { cursor })).rejects.toThrow('ポイント履歴の続きの指定が不正です')
    }
  })

  test('他プレイヤーの行をカーソルに指定できない', async () => {
    const other = await player()
    const [cursor] = await entries(1, other.id)
    await expect(getPointHistory(playerId, { cursor })).rejects.toThrow('ポイント履歴の続きの指定が不正です')
  })

  test('他プレイヤーの履歴の取得自体を拒否する', async () => {
    const other = await player()
    await expect(getPointHistory(other.id)).rejects.toThrow('このポイント履歴を閲覧する権限がありません')
  })

  test('有効な管理者は指定プレイヤーの履歴をページングできる', async () => {
    const expected = await entries(3)
    const admin = await db.admin.create({ data: { email: `backend-history-${randomUUID()}@example.invalid`, name: 'QA history admin', passwordHash: 'not-used-by-auth-mock' } })
    state.user = { id: admin.id, role: 'admin' }
    const first = await getPointHistory(playerId, { limit: 1 })
    const rest = await getPointHistory(playerId, { cursor: first[0].id })
    expect([...first, ...rest].map(row => row.id)).toEqual(expected)
  })

  test('無効化された本人は履歴を取得できない', async () => {
    await db.player.update({ where: { id: playerId }, data: { status: 'suspended' } })
    await expect(getPointHistory(playerId)).rejects.toThrow('プレイヤーアカウントが無効です')
  })
})
