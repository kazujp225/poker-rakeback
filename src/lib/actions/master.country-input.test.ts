import { beforeEach, describe, expect, test, vi } from 'vitest'

const requireAdmin = vi.hoisted(() => vi.fn())
const database = vi.hoisted(() => ({ $transaction: vi.fn(), $queryRaw: vi.fn(), country: { create: vi.fn() }, pokerRoom: { create: vi.fn() } }))
vi.mock('@/lib/auth/require-role', () => ({ requireAdmin, requireShopContext: vi.fn() }))
vi.mock('@/lib/db', () => ({ db: database }))
import { createCountry, createRoom } from './master'

beforeEach(() => {
  vi.resetAllMocks()
  requireAdmin.mockResolvedValue({ id: 'admin', role: 'admin' })
  database.$transaction.mockImplementation(async operation => operation(database))
  database.$queryRaw.mockResolvedValue([{ status: 'active' }])
  database.country.create.mockResolvedValue({ id: 'country' })
  database.pokerRoom.create.mockResolvedValue({ id: 'room' })
})
const country = { code: 'JP', name: '日本', currencyCode: 'JPY', timezone: 'Asia/Tokyo' }

describe('国のタイムゾーン入力', () => {
  test.each(['Asia/Not_A_Zone', 'not-a-zone', ' ', 'X'.repeat(101)])('%sを保存前に拒否する', async timezone => {
    expect((await createCountry({ ...country, timezone })).success).toBe(false)
    expect(database.country.create).not.toHaveBeenCalled()
  })
  test.each(['Asia/Tokyo', 'Asia/Manila', 'America/New_York', 'UTC'])('%sを保存できる', async timezone => {
    expect(await createCountry({ ...country, timezone })).toEqual({ success: true, data: { id: 'country' } })
    expect(database.country.create).toHaveBeenCalledWith({ data: { ...country, timezone } })
  })
  test('前後の空白を除いて保存する', async () => {
    expect((await createCountry({ ...country, timezone: ' Asia/Tokyo ' })).success).toBe(true)
    expect(database.country.create).toHaveBeenCalledWith({ data: country })
  })
})

test('ルームの作成障害は内部例外を返さず調査ログを残す', async () => {
  const error = new Error('private database connection detail')
  database.pokerRoom.create.mockRejectedValue(error)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    await expect(createRoom({ countryId: 'country', name: 'Room' })).resolves.toEqual({ success: false, error: 'ルームの作成に失敗しました' })
    expect(log).toHaveBeenCalledWith('[master.createRoom]', error)
  } finally { log.mockRestore() }
})

test.each([
  () => createCountry(country),
  () => createRoom({ countryId: 'country', name: 'Room' }),
])('認可拒否ではDBへ進まない', async operation => {
  requireAdmin.mockRejectedValue(new Error('denied'))
  await expect(operation()).rejects.toThrow('denied')
  expect(database.country.create).not.toHaveBeenCalled()
  expect(database.pokerRoom.create).not.toHaveBeenCalled()
})
