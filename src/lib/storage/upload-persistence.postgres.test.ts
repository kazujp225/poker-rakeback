import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Prisma } from '@/generated/prisma/client'

const state = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  mode: 'normal' as 'normal' | 'ack-lost' | 'rollback' | 'unverifiable' | 'rollback-unverifiable' | 'pending-commit' | 'reviewed',
  calls: 0,
  storage: new Map<string, Uint8Array>(),
  uploaded: [] as string[],
  removed: [] as string[],
  removeFails: false,
  afterSecondUpload: undefined as (() => Promise<void>) | undefined,
  pids: [] as number[],
  release: () => {},
  gate: Promise.resolve(),
  background: undefined as Promise<unknown> | undefined,
}))
vi.mock('@/lib/auth', () => ({ auth: vi.fn(async () => ({ user: state.user })) }))
// 利用規約への同意は本テストの対象外（同意済みの会員として扱う）
vi.mock('@/lib/terms/consent', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/terms/consent')>(),
  hasCurrentKeyConsent: async () => true,
  recordTermsConsent: async () => true,
}))
vi.mock('@/lib/security/upload-rate-limit', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/security/upload-rate-limit')>(),
  enforceUploadRateLimit: vi.fn(async () => {}),
}))
vi.mock('@/lib/supabase-storage', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/supabase-storage')>(),
  getSupabaseAdmin: () => ({ storage: { from: () => ({
    upload: async (key: string, bytes: Uint8Array) => {
      state.uploaded.push(key)
      state.storage.set(key, bytes)
      if (/-selfie\.|-flight\./.test(key)) await state.afterSecondUpload?.()
      return { error: null }
    },
  }) } }),
  removeStorageObjects: async (keys: Array<string | undefined>) => {
    if (state.removeFails) return false
    for (const key of keys) if (key) { state.removed.push(key); state.storage.delete(key) }
    return true
  },
}))
vi.mock('@/lib/db', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/db')>()
  return { ...actual, db: new Proxy(actual.db, { get(target, property) {
    if (property !== '$transaction') return Reflect.get(target, property)
    return async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: { timeout?: number }) => {
      const call = ++state.calls
      if (['unverifiable', 'rollback-unverifiable'].includes(state.mode) && call > 1) throw new Error('Injected reconciliation connection loss')
      let ready!: () => void
      const callbackFinished = new Promise<void>(resolve => { ready = resolve })
      const transaction = target.$transaction(async tx => {
        const [row] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`
        state.pids[call - 1] = row.pid
        const result = await callback(tx)
        if (call === 1 && ['rollback', 'rollback-unverifiable'].includes(state.mode)) throw new Error('Injected rollback before commit')
        ready()
        if (call === 1 && state.mode === 'pending-commit') await state.gate
        return result
      }, state.mode === 'pending-commit' ? { ...options, timeout: 20_000 } : options)
      if (call === 1 && state.mode === 'pending-commit') {
        state.background = transaction
        void transaction.catch(() => {})
        await callbackFinished
        throw new Error('Injected lost connection while commit is still pending')
      }
      const result = await transaction
      if (call === 1 && state.mode === 'reviewed') {
        await target.kycVerification.updateMany({ where: { playerId: String(state.user.id) }, data: { status: 'approved', passportImageKey: null, selfieImageKey: null } })
        state.storage.clear()
      }
      if (call === 1 && ['ack-lost', 'unverifiable', 'reviewed'].includes(state.mode)) throw new Error('Injected lost acknowledgement after actual commit')
      return result
    }
  } }) }
})

import { db, disconnectDatabase } from '@/lib/db'
import { POST as uploadKyc } from '@/app/api/kyc/upload/route'
import { POST as submitPromo } from '@/app/api/promo/submit/route'

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
const suite = describe.skipIf(!databaseUrl)
let playerId: string
let countryId: string
let promotionId: string
let roomId: string
let imageBytes: Uint8Array<ArrayBuffer>

async function request(kind: 'kyc' | 'promo') {
  const form = new FormData()
  form.set('passport', new File([imageBytes], 'passport.png', { type: 'image/png' }))
  form.set(kind === 'kyc' ? 'selfie' : 'flight', new File([imageBytes], 'second.png', { type: 'image/png' }))
  if (kind === 'promo') {
    form.set('realName', 'TARO YAMADA')
    form.set('consents', JSON.stringify(['promo_terms']))
    form.set('promotionId', promotionId)
    form.set('countryId', countryId)
    form.set('visitStartDate', new Date(Date.now() + 86400_000).toISOString().slice(0, 10))
    form.set('visitEndDate', new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10))
  }
  return (kind === 'kyc' ? uploadKyc : submitPromo)(new Request(`https://example.invalid/api/${kind}`, { method: 'POST', body: form }) as never)
}

async function saved(kind: 'kyc' | 'promo') {
  return kind === 'kyc'
    ? db.kycVerification.findFirst({ where: { playerId } })
    : db.promoApplication.findFirst({ where: { playerId, promotionId } })
}

suite('実PostgreSQLで画像付き申請の保存結果を確認してから補償する', () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== '127.0.0.1' || url.port !== '5433' || url.username !== 'poker' || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error('Dedicated local backend database required')
    vi.stubEnv('DATABASE_URL', databaseUrl!)
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: 'poker', port: 5432 })
    countryId = (await db.country.upsert({ where: { code: 'QZ' }, create: { code: 'QZ', name: 'QA upload country', timezone: 'UTC', currencyCode: 'USD' }, update: {} })).id
    imageBytes = Uint8Array.from(await sharp({ create: { width: 3, height: 2, channels: 3, background: { r: 18, g: 52, b: 86 } } }).png().toBuffer())
  })
  beforeEach(async () => {
    state.mode = 'normal'; state.calls = 0; state.storage.clear(); state.uploaded = []; state.removed = []; state.pids = []; state.background = undefined; state.removeFails = false; state.afterSecondUpload = undefined
    state.gate = new Promise<void>(resolve => { state.release = resolve })
    const key = `backend-upload-${randomUUID()}`
    playerId = (await db.player.create({ data: { email: `${key}@example.invalid`, screenName: key, realNameAlpha: 'ORIGINAL NAME', passwordHash: 'not-used-by-auth-mock', registrationStage: 'tier1' } })).id
    state.user = { id: playerId, role: 'player' }
    roomId = (await db.pokerRoom.create({ data: { countryId, name: key } })).id
    promotionId = (await db.contentItem.create({ data: { title: key, kind: 'promo', status: 'active', targetAllRooms: false, targetRoomIds: [roomId] } })).id
  })
  // Fixtures remain in the dedicated database; never reset shared data.
  afterAll(async () => { await disconnectDatabase(); vi.unstubAllEnvs() })

  for (const kind of ['kyc', 'promo'] as const) {
    test(`${kind}: 正常保存と二重送信の拒否`, async () => {
      const response = await request(kind)
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ success: true, id: (await saved(kind))!.id })
      expect(state.storage.size).toBe(2)
      expect(state.removed).toEqual([])
      expect((await request(kind)).status).toBe(409)
      expect(state.uploaded).toHaveLength(2)
      if (kind === 'promo') {
        expect(await db.shopApproval.count({ where: { promoApplicationId: (await saved(kind))!.id, roomId } })).toBe(1)
        expect(await db.player.findUnique({ where: { id: playerId } })).toMatchObject({ realNameAlpha: 'TARO YAMADA', registrationStage: 'tier2_applied' })
      }
    })

    test(`${kind}: COMMIT後の応答消失でも保存済み画像を削除せず成功を返す`, async () => {
      state.mode = 'ack-lost'
      const response = await request(kind)
      const row = await saved(kind)
      expect(row).not.toBeNull()
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ success: true, id: row!.id })
      expect(state.storage.size).toBe(2)
      expect(state.removed).toEqual([])
    })

    test(`${kind}: 実際のrollbackを確認した場合だけ未使用の両画像を削除する`, async () => {
      state.mode = 'rollback'
      expect((await request(kind)).status).toBe(500)
      expect(await saved(kind)).toBeNull()
      expect(state.storage.size).toBe(0)
      expect(state.removed).toEqual(state.uploaded)
      expect(await db.player.findUnique({ where: { id: playerId } })).toMatchObject({ realNameAlpha: 'ORIGINAL NAME', registrationStage: 'tier1' })
    })

    test(`${kind}: 保存結果の再確認にも接続できない場合は画像を保留する`, async () => {
      state.mode = 'unverifiable'
      expect((await request(kind)).status).toBe(500)
      expect(await saved(kind)).not.toBeNull()
      expect(state.storage.size).toBe(2)
      expect(state.removed).toEqual([])
    })

    test(`${kind}: 未保存でも照合不能なら推測で画像を削除しない`, async () => {
      state.mode = 'rollback-unverifiable'
      expect((await request(kind)).status).toBe(500)
      expect(await saved(kind)).toBeNull()
      expect(state.storage.size).toBe(2)
      expect(state.removed).toEqual([])
    })

    test(`${kind}: rollback後のStorage削除失敗も成功として返さない`, async () => {
      state.mode = 'rollback'; state.removeFails = true
      expect((await request(kind)).status).toBe(500)
      expect(await saved(kind)).toBeNull()
      expect(state.storage.size).toBe(2)
    })

    test(`${kind}: 同時にアップロードした2申請のうち成功した申請の画像を残す`, async () => {
      let uploads = 0
      let releaseUploads!: () => void
      const gate = new Promise<void>(resolve => { releaseUploads = resolve })
      state.afterSecondUpload = async () => { if (++uploads === 2) releaseUploads(); await gate }
      const requests = [request(kind), request(kind)]
      try {
        await vi.waitFor(() => expect(uploads).toBe(2), { timeout: 2500 })
      } finally { releaseUploads() }
      const responses = await Promise.all(requests)
      expect(responses.map(response => response.status).sort()).toEqual([200, 409])
      expect(state.uploaded).toHaveLength(4)
      expect(state.storage.size).toBe(2)
      const row = await saved(kind)
      expect(row).not.toBeNull()
      expect(state.storage.has(row!.passportImageKey!)).toBe(true)
      const secondKey = row && ('selfieImageKey' in row ? row.selfieImageKey : row.flightTicketImageKey)
      expect(state.storage.has(secondKey!)).toBe(true)
      expect(state.removed).toHaveLength(2)
    })

    test(`${kind}: 確定前の応答消失では同じplayerのロック解放を待ってから照合する`, async () => {
      state.mode = 'pending-commit'
      let finished = false
      const response = request(kind).finally(() => { finished = true })
      try {
        await vi.waitFor(async () => {
          expect(state.pids[1]).toBeTypeOf('number')
          const [row] = await db.$queryRaw<Array<{ blockers: number[] }>>`SELECT pg_blocking_pids(${state.pids[1]}::int) AS blockers`
          expect(row.blockers).toContain(state.pids[0])
        }, { timeout: 2500, interval: 20 })
        expect(finished).toBe(false)
        expect(state.storage.size).toBe(2)
      } finally { state.release(); await state.background }
      expect((await response).status).toBe(200)
      expect(await saved(kind)).not.toBeNull()
      expect(state.storage.size).toBe(2)
      expect(state.removed).toEqual([])
    })
  }

  test('promo: 訪問期間が終わった承認済み申込があっても再申込でき、前回の申込は期間終了になる', async () => {
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10)
    const previous = await db.promoApplication.create({ data: {
      playerId, promotionId, countryId, adminStatus: 'approved',
      passportImageKey: 'fixture-only', flightTicketImageKey: 'fixture-only',
      visitStartDate: yesterday, visitEndDate: yesterday,
    } })
    const response = await request('promo')
    expect(response.status).toBe(200)
    const current = await db.promoApplication.findFirst({ where: { playerId, promotionId, adminStatus: 'pending' } })
    expect(await response.json()).toEqual({ success: true, id: current!.id })
    expect(await db.promoApplication.findUnique({ where: { id: previous.id } })).toMatchObject({ adminStatus: 'ended' })
  })

  test('KYC: 保存直後に審査が完了して画像キーが消えても申請IDで保存成功を確認する', async () => {
    state.mode = 'reviewed'
    const response = await request('kyc')
    const row = await saved('kyc')
    expect(row).toMatchObject({ status: 'approved', passportImageKey: null, selfieImageKey: null })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true, id: row!.id })
    expect(state.removed).toEqual([])
  })
})
