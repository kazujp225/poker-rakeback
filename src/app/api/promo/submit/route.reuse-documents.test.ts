import { beforeEach, afterEach, expect, test, vi } from "vitest"

const requirePlayerMock = vi.hoisted(() => vi.fn())
const readFormDataMock = vi.hoisted(() => vi.fn())
const copyMock = vi.hoisted(() => vi.fn())
const uploadMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  promoApplication: { create: vi.fn(), findFirst: vi.fn() },
  contentItem: { findUnique: vi.fn() },
  pokerRoom: { findMany: vi.fn() },
  shopApproval: { createMany: vi.fn() },
  player: { update: vi.fn(), updateMany: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({
  promoApplication: { findFirst: vi.fn() },
  country: { findFirst: vi.fn() },
  contentItem: { findFirst: vi.fn() },
  pokerRoom: { count: vi.fn() },
}))

const consentMock = vi.hoisted(() => ({ hasCurrentKeyConsent: vi.fn(), recordTermsConsent: vi.fn() }))
vi.mock("@/lib/terms/consent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/terms/consent")>()),
  hasCurrentKeyConsent: consentMock.hasCurrentKeyConsent,
  recordTermsConsent: consentMock.recordTermsConsent,
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  AuthError: class AuthError extends Error { statusCode = 401 },
  requirePlayer: requirePlayerMock,
}))
vi.mock("@/lib/security/upload-rate-limit", () => ({
  enforceUploadRateLimit: vi.fn(),
  UploadRateLimitError: class UploadRateLimitError extends Error {},
}))
vi.mock("@/lib/api/body-guard", () => ({
  readMultipartFormData: readFormDataMock,
  UploadRequestError: class UploadRequestError extends Error {},
}))
vi.mock("@/lib/supabase-storage", () => ({
  getSupabaseAdmin: () => ({ storage: { from: () => ({ copy: copyMock, upload: uploadMock }) } }),
  isSupabaseTimeoutError: () => false,
  KYC_BUCKET: "kyc",
  SUPABASE_TIMEOUT_USER_MESSAGE: "timeout",
  removeStorageObjects: vi.fn(),
}))
vi.mock("@/lib/storage/persist-uploaded-images", () => ({
  persistUploadedImages: async (options: { write: (tx: typeof txMock) => Promise<unknown> }) => options.write(txMock),
}))

import { POST } from "./route"
import { KEY_CONSENT_ITEMS, PROMO_CONSENT_KEY } from "@/lib/terms/banana-point"

const allKeyConsents = JSON.stringify([...KEY_CONSENT_ITEMS.map((item) => item.key), PROMO_CONSENT_KEY])

function submit(fields: Record<string, string>) {
  const formData = new FormData()
  for (const [key, value] of Object.entries(fields)) formData.append(key, value)
  readFormDataMock.mockResolvedValue(formData)
  return POST({} as never)
}

const reuseFields = { promotionId: "promo-2", realName: "KENYA NAKAMURA", countryId: "taiwan", reuseApplicationId: "app-1", consents: allKeyConsents }

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-09-30T03:00:00.000Z"))
  requirePlayerMock.mockResolvedValue({ id: "player-1", role: "player" })
  dbMock.country.findFirst.mockResolvedValue({ id: "taiwan" })
  dbMock.contentItem.findFirst.mockResolvedValue({ id: "promo-2", targetAllRooms: true, targetRoomIds: [] })
  copyMock.mockResolvedValue({ error: null })
  txMock.promoApplication.create.mockImplementation(async ({ data }) => data)
  txMock.contentItem.findUnique.mockResolvedValue({ targetAllRooms: true, targetRoomIds: [] })
  txMock.pokerRoom.findMany.mockResolvedValue([])
  consentMock.hasCurrentKeyConsent.mockResolvedValue(false)
  consentMock.recordTermsConsent.mockResolvedValue(true)
})

function mockReusableSource() {
  dbMock.promoApplication.findFirst
    .mockResolvedValueOnce({
      passportImageKey: "promo/player-1/old-passport.jpg",
      flightTicketImageKey: "promo/player-1/old-flight.png",
      visitStartDate: "2026-09-24",
      visitEndDate: "2026-12-31",
    })
    .mockResolvedValueOnce(null)
}

test("重要事項に未同意の会員は、6項目すべてに同意しないと申し込めない（書類の複製もしない）", async () => {
  mockReusableSource()
  const response = await submit({ ...reuseFields, consents: JSON.stringify([PROMO_CONSENT_KEY]) })
  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({ error: "利用規約の重要事項をすべて確認し、同意してください" })
  expect(copyMock).not.toHaveBeenCalled()
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

test("重要事項に同意済みの会員は、規約・特典条件への同意1項目で申し込め、同意を記録する", async () => {
  consentMock.hasCurrentKeyConsent.mockResolvedValue(true)
  mockReusableSource()
  const response = await submit({ ...reuseFields, consents: JSON.stringify([PROMO_CONSENT_KEY]) })
  expect(response.status).toBe(200)
  expect(consentMock.recordTermsConsent).toHaveBeenCalledWith(expect.objectContaining({
    playerId: "player-1",
    context: "promo_application",
    promotionId: "promo-2",
    items: [expect.objectContaining({ key: PROMO_CONSENT_KEY })],
  }))
})

test("同意のチェックが無ければ、重要事項に同意済みでも申し込めない", async () => {
  consentMock.hasCurrentKeyConsent.mockResolvedValue(true)
  mockReusableSource()
  const response = await submit({ ...reuseFields, consents: "[]" })
  expect(response.status).toBe(400)
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

afterEach(() => { vi.useRealTimers() })

test("提出済みの書類を使うと、画像なしで元の申込と同じ期間の申込を作り、画像は複製する", async () => {
  dbMock.promoApplication.findFirst
    .mockResolvedValueOnce({
      passportImageKey: "promo/player-1/old-passport.jpg",
      flightTicketImageKey: "promo/player-1/old-flight.png",
      visitStartDate: "2026-09-24",
      visitEndDate: "2026-12-31",
    })
    .mockResolvedValueOnce(null)

  const response = await submit(reuseFields)

  expect(response.status).toBe(200)
  // 本人・同じ訪問国・審査中か承認済み・期間がまだ終わっていない申込だけを元にできる。
  expect(dbMock.promoApplication.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({
    where: {
      id: "app-1",
      playerId: "player-1",
      countryId: "taiwan",
      adminStatus: { in: ["pending", "approved"] },
      visitEndDate: { gte: "2026-09-30" },
    },
  }))
  expect(uploadMock).not.toHaveBeenCalled()
  expect(copyMock).toHaveBeenCalledTimes(2)
  const [passportFrom, passportTo] = copyMock.mock.calls[0]
  const [flightFrom, flightTo] = copyMock.mock.calls[1]
  expect(passportFrom).toBe("promo/player-1/old-passport.jpg")
  expect(passportTo).toMatch(/^promo\/player-1\/.+-passport\.jpg$/)
  expect(flightFrom).toBe("promo/player-1/old-flight.png")
  expect(flightTo).toMatch(/^promo\/player-1\/.+-flight\.png$/)
  expect(txMock.promoApplication.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      playerId: "player-1",
      promotionId: "promo-2",
      countryId: "taiwan",
      passportImageKey: passportTo,
      flightTicketImageKey: flightTo,
      // 渡航中で開始日が過去でも、元の申込の期間をそのまま使う。
      visitStartDate: "2026-09-24",
      visitEndDate: "2026-12-31",
      adminStatus: "pending",
    }),
  })
})

test("他人の申込・期限切れ・別の国の申込は元にできず、何も作らない", async () => {
  dbMock.promoApplication.findFirst.mockResolvedValue(null)

  const response = await submit(reuseFields)

  expect(response.status).toBe(400)
  await expect(response.json()).resolves.toEqual({
    error: "提出済みの書類を利用できません。パスポートと航空券の画像を提出してください",
  })
  expect(copyMock).not.toHaveBeenCalled()
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

test("書類を使い回さない申込は、今までどおり画像が無ければ受け付けない", async () => {
  const response = await submit({
    promotionId: "promo-2", realName: "KENYA NAKAMURA", countryId: "taiwan",
    visitStartDate: "2026-10-01", visitEndDate: "2026-10-05",
  })

  expect(response.status).toBe(400)
  await expect(response.json()).resolves.toEqual({ error: "パスポートとフライトチケットの画像は必須です" })
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})
