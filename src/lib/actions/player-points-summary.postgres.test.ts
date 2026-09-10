import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  afterLedgerRead: undefined as (() => Promise<void>) | undefined,
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: state.user })) }))
vi.mock('@/lib/points/balance', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/points/balance')>()
  const afterRead = async () => {
    const callback = state.afterLedgerRead
    state.afterLedgerRead = undefined
    await callback?.()
  }
  return {
    ...actual,
    calculatePlayerBalance: async (...args: Parameters<typeof actual.calculatePlayerBalance>) => {
      const result = await actual.calculatePlayerBalance(...args)
      await afterRead()
      return result
    },
    calculatePlayerBalanceDetail: async (...args: Parameters<typeof actual.calculatePlayerBalanceDetail>) => {
      const result = await actual.calculatePlayerBalanceDetail(...args)
      await afterRead()
      return result
    },
  }
})
import { db, disconnectDatabase } from '@/lib/db'
import { getPlayerPointsSummary } from './points'
import { calculateAvailableBalance } from '@/lib/points/balance-calculation'

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
const suite = describe.skipIf(!databaseUrl)
let playerId: string
let now: Date

async function addEntry(pointsDelta: number, entryType = 'grant', offset = -2000, expiresAt: Date | null = new Date(now.getTime() + 86400_000)) {
  const data = {id:randomUUID(),playerId,entryType,pointsDelta,status:'applied',effectiveAt:new Date(now.getTime()+offset),expiresAt,createdAt:new Date()}
  const previous = await db.pointLedgerEntry.findMany({where:{playerId}})
  const balanceAfter = calculateAvailableBalance([...previous,data],data.effectiveAt)
  return db.pointLedgerEntry.create({data:{...data,balanceAfter}})
}

suite('実PostgreSQLでポイント残高・内訳・期限の一貫性', () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== '127.0.0.1' || url.port !== '5433' || url.username !== 'poker' || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error('Dedicated local backend database required')
    vi.stubEnv('DATABASE_URL',databaseUrl!)
    const [actual] = await db.$queryRaw<Array<{name:string;actor:string;port:number}>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({name:url.pathname.slice(1),actor:'poker',port:5432})
  })
  beforeEach(async () => {
    now = new Date()
    const key = `backend-summary-${randomUUID()}`
    const player = await db.player.create({data:{email:`${key}@example.invalid`,screenName:key,realNameAlpha:'QA PLAYER',passwordHash:'not-used-by-auth-mock'}})
    playerId = player.id
    state.user = {id:playerId,role:'player'}
  })
  afterEach(() => { state.afterLedgerRead = undefined; vi.useRealTimers() })
  // Keep append-only fixtures in the dedicated database; never reset shared data.
  afterAll(async () => { await disconnectDatabase(); vi.unstubAllEnvs() })

  test('読取中に別接続で付与が確定しても総残高・内訳・獲得累計は同じsnapshotとなる', async () => {
    await addEntry(100)
    let committed = false
    state.afterLedgerRead = async () => { await addEntry(100,'grant',-1000); committed = true }
    const summary = await getPlayerPointsSummary(playerId)
    expect(committed).toBe(true)
    expect(summary).toMatchObject({currentBalance:100,normalBalance:100,promoBalance:0,earnedPlaytime:100,totalEarned:100})
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:200,normalBalance:200,earnedPlaytime:200})
  })

  test('読取途中で期限を跨いでも残高・内訳・期限は同じ判定時刻を使う', async () => {
    const expiresAt = new Date(now.getTime()+1000)
    await addEntry(100,'grant',-2000,expiresAt)
    vi.useFakeTimers({toFake:['Date']})
    vi.setSystemTime(now)
    state.afterLedgerRead = async () => { vi.setSystemTime(new Date(now.getTime()+2000)) }
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:100,normalBalance:100,promoBalance:0,expiresAt})
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:0,normalBalance:0,promoBalance:0,expiresAt:null})
  })

  test.each([
    [100,0,150,50,0,50],
    [100,50,150,100,0,100],
    [100,150,150,200,50,150],
    [300,50,150,0,0,0],
    [0,50,150,200,50,150],
  ])('債務%s・通常%s・特典%sでも利用可能な内訳の合計が%sと一致する', async (debt,normal,promo,currentBalance,normalBalance,promoBalance) => {
    if (debt) await addEntry(-debt,'adjust',-3000,null)
    if (normal) await addEntry(normal)
    if (promo) await addEntry(promo,'point2_activate',-1000)
    const summary = await getPlayerPointsSummary(playerId)
    expect(summary).toMatchObject({currentBalance,normalBalance,promoBalance})
    expect(summary.normalBalance+summary.promoBalance).toBe(summary.currentBalance)
    if (!currentBalance) expect(summary.expiresAt).toBeNull()
  })

  test('管理者には不足残高を符号付きで返し、内訳とも一致する', async () => {
    await addEntry(-100,'adjust',-3000,null)
    const key = randomUUID()
    const admin = await db.admin.create({data:{email:`backend-summary-${key}@example.invalid`,name:'QA admin',passwordHash:'not-used-by-auth-mock'}})
    state.user = {id:admin.id,role:'admin'}
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:-100,normalBalance:-100,promoBalance:0,expiresAt:null})
  })

  test('使い切ったクレジットの期限を表示せず、残っているクレジットの期限を返す', async () => {
    const later = new Date(now.getTime()+30*86400_000)
    await addEntry(100)
    await addEntry(100,'grant',-1500,later)
    await addEntry(-100,'purchase',-1000,null)
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:100,expiresAt:later})
    await addEntry(-100,'purchase',-500,null)
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:0,expiresAt:null})
  })

  test('一部消費した期限付きポイントと無期限ポイントを区別する', async () => {
    const expiry = new Date(now.getTime()+86400_000)
    await addEntry(100,'grant',-3000,expiry)
    await addEntry(100,'grant',-2000,null)
    await addEntry(-50,'purchase',-1000,null)
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:150,expiresAt:expiry})
    await addEntry(-50,'purchase',-500,null)
    expect(await getPlayerPointsSummary(playerId)).toMatchObject({currentBalance:100,expiresAt:null})
  })

  test('他プレイヤーは残高サマリーを取得できない', async () => {
    const other = await db.player.create({data:{email:`backend-summary-${randomUUID()}@example.invalid`,screenName:'other',realNameAlpha:'QA OTHER',passwordHash:'not-used-by-auth-mock'}})
    state.user = {id:other.id,role:'player'}
    await expect(getPlayerPointsSummary(playerId)).rejects.toThrow('このプレイヤー情報を閲覧する権限がありません')
  })
})
