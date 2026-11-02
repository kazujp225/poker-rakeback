import { beforeEach, afterEach, expect, test, vi } from "vitest"

const requireRoleMock = vi.hoisted(() => vi.fn())
const readFormDataMock = vi.hoisted(() => vi.fn())
const copyMock = vi.hoisted(() => vi.fn())
const uploadMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  promoApplication: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
  contentItem: { findUnique: vi.fn() },
  pokerRoom: { findMany: vi.fn() },
  shopApproval: { createMany: vi.fn() },
  player: { update: vi.fn(), updateMany: vi.fn() },
  termsConsent: { create: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({
  promoApplication: { findFirst: vi.fn() },
  player: { findFirst: vi.fn() },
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
  requireRole: requireRoleMock,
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
  requireRoleMock.mockResolvedValue({ id: "player-1", role: "player" })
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

test("管理者は指定した有効プレイヤーの代理申請を作成し、操作者を別履歴に記録する", async () => {
  requireRoleMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.player.findFirst.mockResolvedValue({ id: "player-1" })
  mockReusableSource()
  const response = await submit({ ...reuseFields, playerId: "player-1", proxyConfirmed: "true" })
  expect(response.status).toBe(200)
  expect(requireRoleMock).toHaveBeenCalledWith("player", "admin")
  expect(txMock.promoApplication.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ playerId: "player-1", adminStatus: "pending" }) }))
  expect(txMock.termsConsent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
    playerId: "player-1", context: "admin_proxy", conditionsSnapshot: expect.stringContaining("admin-1"),
  }) }))
  expect(consentMock.recordTermsConsent).not.toHaveBeenCalled()
  expect(consentMock.hasCurrentKeyConsent).not.toHaveBeenCalled()
})

test("管理者の代理申請は本人確認のチェックを必須にする", async () => {
  requireRoleMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  expect((await submit({ ...reuseFields, playerId: "player-1" })).status).toBe(400)
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

test("管理者は存在しない・無効なプレイヤーの代理申請を作れない", async () => {
  requireRoleMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.player.findFirst.mockResolvedValue(null)
  expect((await submit({ ...reuseFields, playerId: "missing", proxyConfirmed: "true" })).status).toBe(404)
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

test("プレイヤーが代理用IDを送っても他人の申請を作れない", async () => {
  mockReusableSource()
  expect((await submit({ ...reuseFields, playerId: "another-player", proxyConfirmed: "true" })).status).toBe(200)
  expect(txMock.promoApplication.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ playerId: "player-1" }) }))
  expect(txMock.termsConsent.create).not.toHaveBeenCalled()
})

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
    consents: allKeyConsents,
  })

  expect(response.status).toBe(400)
  await expect(response.json()).resolves.toEqual({ error: "パスポートの画像は必須です" })
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

test.each([[true, true], [true, false], [false, true], [false, false]])(
  "書類の必須設定を独立して扱う passport=%s flight=%s", async (requiresPassport, requiresFlightTicket) => {
    dbMock.contentItem.findFirst.mockResolvedValue({ id: "promo-2", targetAllRooms: true, requiresPassport, requiresFlightTicket })
    dbMock.promoApplication.findFirst.mockResolvedValueOnce({
      passportImageKey: requiresPassport ? "promo/player-1/passport.jpg" : "",
      flightTicketImageKey: requiresFlightTicket ? "promo/player-1/flight.jpg" : "",
      visitStartDate: "2026-09-24", visitEndDate: "2026-12-31",
    }).mockResolvedValueOnce(null)
    const response = await submit(reuseFields)
    expect(response.status).toBe(200)
    const data = txMock.promoApplication.create.mock.calls[0][0].data
    expect(Boolean(data.passportImageKey)).toBe(requiresPassport)
    expect(Boolean(data.flightTicketImageKey)).toBe(requiresFlightTicket)
    expect(copyMock).toHaveBeenCalledTimes(Number(requiresPassport) + Number(requiresFlightTicket))
  },
)

test("両方任意なら画像も流用元もなしで申請できる", async () => {
  dbMock.contentItem.findFirst.mockResolvedValue({ id: "promo-2", targetAllRooms: true, requiresPassport: false, requiresFlightTicket: false })
  const response = await submit({ promotionId: "promo-2", realName: "TARO YAMADA", countryId: "taiwan", visitStartDate: "2026-10-01", visitEndDate: "2026-10-03", consents: allKeyConsents })
  expect(response.status).toBe(200)
  expect(txMock.promoApplication.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ passportImageKey: "", flightTicketImageKey: "" }) }))
  expect(uploadMock).not.toHaveBeenCalled()
  expect(copyMock).not.toHaveBeenCalled()
})

test.each([[true, false, "パスポート"], [false, true, "航空券"]] as const)(
  "必須の書類がない申請を拒否する passport=%s flight=%s", async (requiresPassport, requiresFlightTicket, label) => {
    dbMock.contentItem.findFirst.mockResolvedValue({ id: "promo-2", targetAllRooms: true, requiresPassport, requiresFlightTicket })
    const response = await submit({ promotionId: "promo-2", realName: "TARO YAMADA", countryId: "taiwan", visitStartDate: "2026-10-01", visitEndDate: "2026-10-03", consents: allKeyConsents })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: `${label}の画像は必須です` })
    expect(txMock.promoApplication.create).not.toHaveBeenCalled()
  },
)

// 期間が終わった承認済みの申込があっても、同じ特典に再エントリーできる（2026-10 不具合）。
const reentryFields = { promotionId: "promo-2", realName: "TARO YAMADA", countryId: "taiwan", visitStartDate: "2026-10-01", visitEndDate: "2026-10-03", consents: allKeyConsents }
const noDocumentsPromo = { id: "promo-2", targetAllRooms: true, requiresPassport: false, requiresFlightTicket: false }

test("申込済みの判定は、審査中か、承認済みでまだ期間が終わっていない申込だけを見る", async () => {
  dbMock.contentItem.findFirst.mockResolvedValue(noDocumentsPromo)
  expect((await submit(reentryFields)).status).toBe(200)
  expect(dbMock.promoApplication.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      playerId: "player-1",
      promotionId: "promo-2",
      OR: [
        { adminStatus: "pending" },
        { adminStatus: "approved", visitEndDate: { gte: "2026-09-30" } },
      ],
    },
  }))
})

test("再エントリーでは、期間の終わった承認済み申込を作成前に ended へ移してから新しい申込を作る", async () => {
  dbMock.contentItem.findFirst.mockResolvedValue(noDocumentsPromo)
  expect((await submit(reentryFields)).status).toBe(200)
  expect(txMock.promoApplication.updateMany).toHaveBeenCalledWith({
    where: { playerId: "player-1", promotionId: "promo-2", adminStatus: "approved", visitEndDate: { lt: "2026-09-30" } },
    data: { adminStatus: "ended" },
  })
  // 一意制約（pending/approved は1件まで）に当たらないよう、ended への移動が作成より先。
  expect(txMock.promoApplication.updateMany.mock.invocationCallOrder[0])
    .toBeLessThan(txMock.promoApplication.create.mock.invocationCallOrder[0])
  expect(txMock.promoApplication.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ playerId: "player-1", promotionId: "promo-2", adminStatus: "pending" }),
  }))
})

test("期間中の承認済み申込や審査中の申込があるときは、今までどおり申し込めず何も変えない", async () => {
  dbMock.contentItem.findFirst.mockResolvedValue(noDocumentsPromo)
  dbMock.promoApplication.findFirst.mockResolvedValue({ id: "app-active" })
  const response = await submit(reentryFields)
  expect(response.status).toBe(409)
  expect(await response.json()).toEqual({ error: "この会員限定特典にはすでに申し込み済みです" })
  expect(txMock.promoApplication.updateMany).not.toHaveBeenCalled()
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

// 15:30 UTC は日本では翌日 00:30、マニラではまだ当日 23:30。訪問期間は訪問国の暦日で扱う。
test("今日は日本時間ではなく訪問国の日付で判定し、マニラ訪問なら当日開始を受け付ける", async () => {
  vi.setSystemTime(new Date("2026-09-30T15:30:00.000Z"))
  dbMock.country.findFirst.mockResolvedValue({ id: "ph", timezone: "Asia/Manila" })
  dbMock.contentItem.findFirst.mockResolvedValue(noDocumentsPromo)
  const fields = { ...reentryFields, countryId: "ph", visitStartDate: "2026-09-30", visitEndDate: "2026-10-03" }
  expect((await submit(fields)).status).toBe(200)
  expect(dbMock.country.findFirst).toHaveBeenCalledWith({ where: { id: "ph", status: "active" }, select: { id: true, timezone: true } })
  expect(dbMock.promoApplication.findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      OR: [{ adminStatus: "pending" }, { adminStatus: "approved", visitEndDate: { gte: "2026-09-30" } }],
    }),
  }))
  expect(txMock.promoApplication.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ visitEndDate: { lt: "2026-09-30" } }),
  }))
})

test("日本訪問なら同じ時刻ではもう翌日なので、前日開始は受け付けない", async () => {
  vi.setSystemTime(new Date("2026-09-30T15:30:00.000Z"))
  dbMock.country.findFirst.mockResolvedValue({ id: "jp", timezone: "Asia/Tokyo" })
  dbMock.contentItem.findFirst.mockResolvedValue(noDocumentsPromo)
  const response = await submit({ ...reentryFields, countryId: "jp", visitStartDate: "2026-09-30", visitEndDate: "2026-10-03" })
  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({ error: "訪問予定日は今日以降を指定してください" })
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

const newFields = { promotionId: "promo-2", realName: "KONDO KATSUYUKI", countryId: "taiwan", consents: allKeyConsents }

function mockNoDocumentPromotion() {
  dbMock.contentItem.findFirst.mockResolvedValue({ id: "promo-2", targetAllRooms: true, targetRoomIds: [], requiresPassport: false, requiresFlightTicket: false })
  dbMock.promoApplication.findFirst.mockResolvedValue(null)
}

test("管理者の代理申請は、すでに始まった代行稼働を含められるよう過去の開始日を受け付ける", async () => {
  requireRoleMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.player.findFirst.mockResolvedValue({ id: "player-1" })
  mockNoDocumentPromotion()

  const response = await submit({ ...newFields, playerId: "player-1", proxyConfirmed: "true", visitStartDate: "2026-09-28", visitEndDate: "2026-10-05" })

  expect(response.status).toBe(200)
  expect(txMock.promoApplication.create).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ playerId: "player-1", visitStartDate: "2026-09-28", visitEndDate: "2026-10-05" }),
  }))
})

test("代理申請でも、訪問国の今日から90日より前の開始日は受け付けない", async () => {
  requireRoleMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  dbMock.player.findFirst.mockResolvedValue({ id: "player-1" })
  mockNoDocumentPromotion()

  const response = await submit({ ...newFields, playerId: "player-1", proxyConfirmed: "true", visitStartDate: "2026-07-01", visitEndDate: "2026-07-10" })

  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({ error: "代理申請の訪問開始日は90日前以降を指定してください" })
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})

test("プレイヤー本人の申込は、これまでどおり過去の開始日を受け付けない", async () => {
  mockNoDocumentPromotion()

  const response = await submit({ ...newFields, visitStartDate: "2026-09-28", visitEndDate: "2026-10-05" })

  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({ error: "訪問予定日は今日以降を指定してください" })
  expect(txMock.promoApplication.create).not.toHaveBeenCalled()
})
