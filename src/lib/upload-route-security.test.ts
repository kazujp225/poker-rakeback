import sharp from "sharp"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { MAX_UPLOAD_BODY_BYTES, UPLOAD_BODY_TOO_LARGE_MESSAGE } from "@/lib/api/body-guard"
import { MAX_IMAGE_FILE_BYTES } from "@/lib/storage/image-normalization"

const requireAdminMock = vi.hoisted(() => vi.fn())
const requirePlayerMock = vi.hoisted(() => vi.fn())
const uploadMock = vi.hoisted(() => vi.fn())
const removeStorageObjectsMock = vi.hoisted(() => vi.fn())
const kycCreateMock = vi.hoisted(() => vi.fn())
const kycFindFirstMock = vi.hoisted(() => vi.fn())
const countryFindFirstMock = vi.hoisted(() => vi.fn())
const contentFindFirstMock = vi.hoisted(() => vi.fn())
const promoFindFirstMock = vi.hoisted(() => vi.fn())
const pokerRoomCountMock = vi.hoisted(() => vi.fn())
const transactionMock = vi.hoisted(() => vi.fn())
const promoCreateMock = vi.hoisted(() => vi.fn())
const playerUpdateMock = vi.hoisted(() => vi.fn())
const playerUpdateManyMock = vi.hoisted(() => vi.fn())
const enforceUploadRateLimitMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  AuthError: class AuthError extends Error {
    constructor(
      message: string,
      readonly statusCode = 401,
    ) {
      super(message)
      this.name = "AuthError"
    }
  },
  requireAdmin: requireAdminMock,
  requirePlayer: requirePlayerMock,
  // 特典申込は管理者の代理申請も受けるため requireRole("player", "admin") を使う
  requireRole: requirePlayerMock,
}))
// 利用規約への同意は本テストの対象外（同意済みの会員として扱う）
vi.mock("@/lib/terms/consent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/terms/consent")>()),
  hasCurrentKeyConsent: async () => true,
  recordTermsConsent: async () => true,
}))
vi.mock("@/lib/db", () => ({
  db: {
    kycVerification: { create: kycCreateMock, findFirst: kycFindFirstMock },
    country: { findFirst: countryFindFirstMock },
    contentItem: { findFirst: contentFindFirstMock },
    promoApplication: { findFirst: promoFindFirstMock },
    pokerRoom: { count: pokerRoomCountMock },
    $transaction: transactionMock,
  },
}))
vi.mock("@/lib/supabase-storage", () => ({
  KYC_BUCKET: "kyc",
  SUPABASE_TIMEOUT_USER_MESSAGE: "時間内に処理できませんでした",
  isSupabaseTimeoutError: () => false,
  removeStorageObjects: removeStorageObjectsMock,
  getSupabaseAdmin: () => ({
    storage: { from: () => ({ upload: uploadMock }) },
  }),
}))
vi.mock("@/lib/security/upload-rate-limit", () => ({
  UploadRateLimitError: class UploadRateLimitError extends Error {
    constructor(
      readonly status: 400 | 429 | 500,
      message: string,
      readonly retryAfterSeconds?: number,
    ) {
      super(message)
      this.name = "UploadRateLimitError"
    }
  },
  enforceUploadRateLimit: enforceUploadRateLimitMock,
}))

import { POST as uploadContent } from "@/app/api/content/upload/route"
import { POST as uploadKyc } from "@/app/api/kyc/upload/route"
import { POST as submitPromo } from "@/app/api/promo/submit/route"
import { AuthError } from "@/lib/auth/require-role"
import { UploadRateLimitError } from "@/lib/security/upload-rate-limit"

type ImageFormat = "jpeg" | "png" | "webp"

async function image(
  name: string,
  format: ImageFormat = "png",
  declaredType = "application/octet-stream",
): Promise<File> {
  const buffer = await sharp({
    create: {
      width: 3,
      height: 2,
      channels: 3,
      background: { r: 18, g: 52, b: 86 },
    },
  })
    .toFormat(format)
    .toBuffer()
  return new File([Uint8Array.from(buffer)], name, { type: declaredType })
}

function uploadRequest(form: FormData): Request {
  return new Request("https://example.test/api/upload", {
    method: "POST",
    body: form,
  })
}

function futureDate(days: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

async function promoForm(): Promise<FormData> {
  const form = new FormData()
  form.set("realName", "TARO YAMADA")
  form.set("promotionId", "promo-1")
  form.set("consents", JSON.stringify(["promo_terms"]))
  form.set("countryId", "country-1")
  form.set("visitStartDate", futureDate(1))
  form.set("visitEndDate", futureDate(2))
  form.set("passport", await image("passport.php", "png", "text/x-php"))
  form.set("flight", await image("../../flight.jpg", "jpeg", "text/plain"))
  return form
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  requirePlayerMock.mockResolvedValue({ id: "player-1", role: "player" })
  uploadMock.mockResolvedValue({ data: {}, error: null })
  removeStorageObjectsMock.mockResolvedValue(true)
  enforceUploadRateLimitMock.mockResolvedValue(undefined)
  kycCreateMock.mockResolvedValue({ id: "kyc-1" })
  kycFindFirstMock.mockReset().mockResolvedValue(null)
  countryFindFirstMock.mockResolvedValue({ id: "country-1" })
  contentFindFirstMock.mockResolvedValue({
    id: "promo-1",
    targetAllRooms: true,
    targetRoomIds: [],
  })
  promoFindFirstMock.mockResolvedValue(null)
  promoCreateMock.mockResolvedValue({ id: "application-1" })
  playerUpdateMock.mockResolvedValue({})
  playerUpdateManyMock.mockResolvedValue({ count: 1 })
  transactionMock.mockImplementation((callback) =>
    callback({
      $queryRaw: vi.fn(async () => [{ id: "player-1" }]),
      kycVerification: { create: kycCreateMock, findFirst: kycFindFirstMock },
      promoApplication: { create: promoCreateMock, updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      player: { update: playerUpdateMock, updateMany: playerUpdateManyMock },
      contentItem: {
        findUnique: vi.fn(async () => ({ targetAllRooms: false, targetRoomIds: [] })),
      },
      pokerRoom: { findMany: vi.fn(async () => []) },
      shopApproval: { createMany: vi.fn(async () => ({ count: 0 })) },
    }),
  )
})

describe("upload route image security", () => {
  test("contentはdecoded形式で再encodeしたpayload・key・contentTypeだけを保存する", async () => {
    const form = new FormData()
    form.set("image", await image("../../banner.php", "png", "text/x-php"))

    const response = await uploadContent(uploadRequest(form) as never)

    expect(response.status).toBe(200)
    expect(uploadMock).toHaveBeenCalledTimes(1)
    const [key, payload, options] = uploadMock.mock.calls[0]
    expect(key).toMatch(/^content\/admin-1\/[A-Za-z0-9_-]{18}\.png$/)
    expect(options).toMatchObject({ contentType: "image/png", upsert: false })
    await expect(sharp(payload).metadata()).resolves.toMatchObject({ format: "png" })
  })

  test("KYCは2画像を正規化しclient filename/MIMEをkeyへ混ぜない", async () => {
    const form = new FormData()
    form.set("passport", await image("passport.php", "jpeg", "text/x-php"))
    form.set("selfie", await image("a.jpg%00.html", "webp", "image/jpeg"))

    const response = await uploadKyc(uploadRequest(form) as never)

    expect(response.status).toBe(200)
    expect(uploadMock).toHaveBeenCalledTimes(2)
    expect(uploadMock.mock.calls[0][0]).toMatch(
      /^player-1\/[A-Za-z0-9_-]{12}-passport\.jpg$/,
    )
    expect(uploadMock.mock.calls[0][2]).toMatchObject({ contentType: "image/jpeg" })
    expect(uploadMock.mock.calls[1][0]).toMatch(
      /^player-1\/[A-Za-z0-9_-]{12}-selfie\.webp$/,
    )
    expect(uploadMock.mock.calls[1][2]).toMatchObject({ contentType: "image/webp" })
    expect(kycCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        passportImageKey: uploadMock.mock.calls[0][0],
        selfieImageKey: uploadMock.mock.calls[1][0],
      }),
    })
  })

  test("promoは2画像を正規化してから保存する", async () => {
    const response = await submitPromo(uploadRequest(await promoForm()) as never)

    expect(response.status).toBe(200)
    expect(uploadMock).toHaveBeenCalledTimes(2)
    expect(uploadMock.mock.calls[0][0]).toMatch(
      /^promo\/player-1\/[A-Za-z0-9_-]{12}-passport\.png$/,
    )
    expect(uploadMock.mock.calls[0][2]).toMatchObject({ contentType: "image/png" })
    expect(uploadMock.mock.calls[1][0]).toMatch(
      /^promo\/player-1\/[A-Za-z0-9_-]{12}-flight\.jpg$/,
    )
    expect(uploadMock.mock.calls[1][2]).toMatchObject({ contentType: "image/jpeg" })
  })

  test("PHP偽装画像を400で拒否して保存しない", async () => {
    const form = new FormData()
    form.set(
      "image",
      new File([new TextEncoder().encode("<?php echo 'x'; ?>")], "safe.png", {
        type: "image/png",
      }),
    )

    const response = await uploadContent(uploadRequest(form) as never)

    expect(response.status).toBe(400)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("truncated画像を400で拒否して保存しない", async () => {
    const form = new FormData()
    form.set(
      "passport",
      new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "passport.jpg", {
        type: "image/jpeg",
      }),
    )

    const response = await uploadKyc(uploadRequest(form) as never)

    expect(response.status).toBe(400)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("1画像が10MiBを超えたら413で拒否する", async () => {
    const form = new FormData()
    form.set(
      "image",
      new File([new Uint8Array(MAX_IMAGE_FILE_BYTES + 1)], "huge.png", {
        type: "image/png",
      }),
    )

    const response = await uploadContent(uploadRequest(form) as never)

    expect(response.status).toBe(413)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("contentの2画像目を413で拒否する", async () => {
    const form = new FormData()
    form.set("image", await image("one.png"))
    form.set("extra", await image("two.png"))

    const response = await uploadContent(uploadRequest(form) as never)

    expect(response.status).toBe(413)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("KYCの3画像目を413で拒否する", async () => {
    const form = new FormData()
    form.set("passport", await image("one.png"))
    form.set("selfie", await image("two.png"))
    form.set("extra", await image("three.png"))

    const response = await uploadKyc(uploadRequest(form) as never)

    expect(response.status).toBe(413)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("promoの3画像目を413で拒否する", async () => {
    const form = await promoForm()
    form.set("extra", await image("three.png"))

    const response = await submitPromo(uploadRequest(form) as never)

    expect(response.status).toBe(413)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test.each([
    ["content", uploadContent, requireAdminMock],
    ["KYC", uploadKyc, requirePlayerMock],
    ["promo", submitPromo, requirePlayerMock],
  ] as const)("%sは認証失敗時にbody上限判定より先に終了する", async (_name, route, auth) => {
    auth.mockRejectedValueOnce(new Error("unauthorized"))
    const request = new Request("https://example.test/api/content/upload", {
      method: "POST",
      headers: { "content-length": String(MAX_UPLOAD_BODY_BYTES + 1) },
      body: "x",
    })

    await route(request as never)

    expect(request.bodyUsed).toBe(false)
    expect(enforceUploadRateLimitMock).not.toHaveBeenCalled()
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test.each([
    ["content", uploadContent, requireAdminMock],
    ["KYC", uploadKyc, requirePlayerMock],
    ["promo", submitPromo, requirePlayerMock],
  ] as const)("%sはauth直後・body読取前にrate limitを消費する", async (
    _name,
    route,
    auth,
  ) => {
    const order: string[] = []
    auth.mockImplementationOnce(async () => {
      order.push("auth")
      return { id: "actor-1", role: _name === "content" ? "admin" : "player" }
    })
    enforceUploadRateLimitMock.mockImplementationOnce(async () => {
      order.push("rate")
      throw new UploadRateLimitError(429, "アップロード回数が多すぎます", 37)
    })
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      body: "must remain unread",
    })

    const response = await route(request as never)

    expect(order).toEqual(["auth", "rate"])
    expect(response.status).toBe(429)
    expect(response.headers.get("retry-after")).toBe("37")
    expect(request.bodyUsed).toBe(false)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test.each([
    ["content", uploadContent],
    ["KYC", uploadKyc],
    ["promo", submitPromo],
  ] as const)("%sはrate limit DB障害を固定500にしbodyを読まない", async (
    _name,
    route,
  ) => {
    enforceUploadRateLimitMock.mockRejectedValueOnce(
      new UploadRateLimitError(500, "アップロードを処理できません"),
    )
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      body: "must remain unread",
    })

    const response = await route(request as never)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: "アップロードを処理できません" })
    expect(request.bodyUsed).toBe(false)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test.each([
    ["content 401", uploadContent, requireAdminMock, 401, "認証が必要です"],
    ["content 403", uploadContent, requireAdminMock, 403, "この操作の権限がありません"],
    ["KYC 401", uploadKyc, requirePlayerMock, 401, "認証が必要です"],
    ["KYC 403", uploadKyc, requirePlayerMock, 403, "この操作の権限がありません"],
    ["promo 401", submitPromo, requirePlayerMock, 401, "認証が必要です"],
    ["promo 403", submitPromo, requirePlayerMock, 403, "この操作の権限がありません"],
  ] as const)("%s AuthErrorを固定status/messageへ変換する", async (
    _name,
    route,
    auth,
    status,
    message,
  ) => {
    auth.mockRejectedValueOnce(new AuthError("internal auth detail", status))
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      body: "not parsed",
    })

    const response = await route(request as never)

    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ error: message })
    expect(request.bodyUsed).toBe(false)
    expect(enforceUploadRateLimitMock).not.toHaveBeenCalled()
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test.each([
    ["content", uploadContent, requireAdminMock, "画像のアップロードに失敗しました"],
    ["KYC", uploadKyc, requirePlayerMock, "アップロードに失敗しました"],
    ["promo", submitPromo, requirePlayerMock, "申込に失敗しました"],
  ] as const)("%sは未知errorを固定500へ閉じる", async (
    _name,
    route,
    auth,
    publicMessage,
  ) => {
    auth.mockRejectedValueOnce(new Error("unexpected auth backend failure"))
    const request = new Request("https://example.test/api/upload", {
      method: "POST",
      body: "not parsed",
    })

    const response = await route(request as never)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: publicMessage })
    expect(request.bodyUsed).toBe(false)
    expect(enforceUploadRateLimitMock).not.toHaveBeenCalled()
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test.each([
    ["passport", 400],
    ["selfie", 413],
  ] as const)(
    "KYCの同名file field %s重複を拒否する",
    async (field, status) => {
      const form = new FormData()
      form.set("passport", await image("passport.png"))
      if (field === "selfie") form.set("selfie", await image("selfie.png"))
      form.append(field, await image("duplicate.png"))

      const response = await uploadKyc(uploadRequest(form) as never)

      expect(response.status).toBe(status)
      expect(uploadMock).not.toHaveBeenCalled()
    },
  )

  test("KYCの未許可file fieldを400で拒否する", async () => {
    const form = new FormData()
    form.set("passport", await image("passport.png"))
    form.set("untrusted", await image("ignored.png"))

    const response = await uploadKyc(uploadRequest(form) as never)

    expect(response.status).toBe(400)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("request全体が12MiB超なら固定文言の413にする", async () => {
    const request = new Request("https://example.test/api/content/upload", {
      method: "POST",
      headers: { "content-length": String(MAX_UPLOAD_BODY_BYTES + 1) },
      body: "x",
    })

    const response = await uploadContent(request as never)

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: UPLOAD_BODY_TOO_LARGE_MESSAGE })
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("Content-Length欠落でも実streamが12MiB超なら固定文言の413にする", async () => {
    let index = 0
    const cancel = vi.fn()
    const chunks = [
      new Uint8Array(8 * 1024 * 1024),
      new Uint8Array(4 * 1024 * 1024 + 1),
    ]
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          const chunk = chunks[index++]
          if (chunk) controller.enqueue(chunk)
          else controller.close()
        },
        cancel,
      },
      { highWaterMark: 0 },
    )
    const request = new Request("https://example.test/api/content/upload", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit & { duplex: "half" })

    const response = await uploadContent(request as never)

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: UPLOAD_BODY_TOO_LARGE_MESSAGE })
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(uploadMock).not.toHaveBeenCalled()
  })
})

describe("promo申込の構造化入力", () => {
  test.each(["2028-02-30", "2027-02-29", "2027-04-31"])("実在しない訪問日 %s はアップロード前に400で拒否する", async value => {
    const form = await promoForm()
    form.set("visitStartDate", value)
    form.set("visitEndDate", "2028-12-31")
    const response = await submitPromo(uploadRequest(form) as never)
    expect(response.status).toBe(400)
    expect(countryFindFirstMock).not.toHaveBeenCalled()
    expect(uploadMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })

  test.each(["promotionId", "countryId"])("%s にファイルを送ってもDBまで到達しない", async field => {
    const form = await promoForm()
    form.delete("flight")
    form.set(field, await image("unexpected.png"))
    const response = await submitPromo(uploadRequest(form) as never)
    expect(response.status).toBe(400)
    expect(countryFindFirstMock).not.toHaveBeenCalled()
    expect(uploadMock).not.toHaveBeenCalled()
  })
})


describe("別の特典申込でも登録段階を後退させない", () => {
  test.each([
    ["tier1", "tier2_applied"],
    ["tier2_applied", "tier2_applied"],
    ["tier2_approved", "tier2_approved"],
    ["tier3", "tier3"],
  ])("%s のプレイヤーは申込後 %s を維持する", async (initial, expected) => {
    let stage = initial
    playerUpdateMock.mockImplementation(async ({ data }) => {
      if (data.registrationStage) stage = data.registrationStage
      return {}
    })
    playerUpdateManyMock.mockImplementation(async ({ where, data }) => {
      if (!where.registrationStage || where.registrationStage.in.includes(stage)) {
        stage = data.registrationStage
        return { count: 1 }
      }
      return { count: 0 }
    })
    const response = await submitPromo(uploadRequest(await promoForm()) as never)
    expect(response.status).toBe(200)
    expect(stage).toBe(expected)
    expect(playerUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ realNameAlpha: "TARO YAMADA" }) }))
  })
})


describe("書類アップロードの例外と補償処理", () => {
  test("KYC重複確認のDB障害時は画像を保存しない", async () => {
    kycFindFirstMock.mockRejectedValue(new Error("database unavailable"))
    const form = new FormData()
    form.set("passport", await image("passport.png"))
    const response = await uploadKyc(uploadRequest(form) as never)
    expect(response.status).toBe(500)
    expect(uploadMock).not.toHaveBeenCalled()
  })

  test("アップロード中に別申請が承認されても重複作成せず、新規画像を回収する", async () => {
    kycFindFirstMock.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "approved-kyc" })
    const form = new FormData()
    form.set("passport", await image("passport.png"))
    const response = await uploadKyc(uploadRequest(form) as never)
    expect(response.status).toBe(409)
    expect(kycCreateMock).not.toHaveBeenCalled()
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([uploadMock.mock.calls[0][0], undefined])
  })

  test.each(["kyc", "promo"])("%s: 2枚目のuploadが例外を投げても1枚目を放置しない", async kind => {
    uploadMock.mockResolvedValueOnce({ data: {}, error: null }).mockRejectedValueOnce(new Error("connection reset"))
    const form = kind === "promo" ? await promoForm() : new FormData()
    if (kind === "kyc") {
      form.set("passport", await image("passport.png"))
      form.set("selfie", await image("selfie.png"))
    }
    const response = await (kind === "promo" ? submitPromo : uploadKyc)(uploadRequest(form) as never)
    expect(response.status).toBe(500)
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([uploadMock.mock.calls[0][0]])
    expect(kycCreateMock).not.toHaveBeenCalled()
    expect(transactionMock).not.toHaveBeenCalled()
  })
})
