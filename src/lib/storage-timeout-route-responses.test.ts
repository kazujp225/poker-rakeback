import { beforeEach, describe, expect, test, vi } from "vitest";
import sharp from "sharp";

const timeoutError = vi.hoisted(() => ({ code: "SUPABASE_REQUEST_TIMEOUT" }));
const uploadMock = vi.hoisted(() => vi.fn());
const removeStorageObjectsMock = vi.hoisted(() => vi.fn());
const downloadMock = vi.hoisted(() => vi.fn());
const createSignedUrlMock = vi.hoisted(() => vi.fn());
const kycCreateMock = vi.hoisted(() => vi.fn());
const countryFindFirstMock = vi.hoisted(() => vi.fn());
const contentFindFirstMock = vi.hoisted(() => vi.fn());
const promoFindFirstMock = vi.hoisted(() => vi.fn());
const transactionMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/require-role", () => ({
  AuthError: class AuthError extends Error {
    constructor(
      message: string,
      readonly statusCode = 401,
    ) {
      super(message);
      this.name = "AuthError";
    }
  },
  requireAdmin: vi.fn().mockResolvedValue({ id: "admin-1", role: "admin" }),
  requirePlayer: vi.fn().mockResolvedValue({ id: "player-1", role: "player" }),
  requireRole: vi.fn().mockResolvedValue({ id: "player-1", role: "player" }),
}));
// 利用規約への同意は本テストの対象外（同意済みの会員として扱う）
vi.mock("@/lib/terms/consent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/terms/consent")>()),
  hasCurrentKeyConsent: async () => true,
  recordTermsConsent: async () => true,
}));
vi.mock("@/lib/db", () => ({
  db: {
    kycVerification: { create: kycCreateMock, findFirst: vi.fn(async () => null) },
    country: { findFirst: countryFindFirstMock },
    contentItem: { findFirst: contentFindFirstMock },
    promoApplication: { findFirst: promoFindFirstMock },
    pokerRoom: { count: vi.fn(), findFirst: vi.fn(async () => null) },
    tournament: { findFirst: vi.fn(async () => null) },
    $queryRaw: vi.fn(async () => [{ registered: true }]),
    $transaction: transactionMock,
  },
}));
vi.mock("@/lib/supabase-storage", () => ({
  KYC_BUCKET: "kyc",
  SUPABASE_TIMEOUT_USER_MESSAGE: "時間内に処理できませんでした",
  isSupabaseTimeoutError: (error: unknown) => error === timeoutError,
  removeStorageObjects: removeStorageObjectsMock,
  getSupabaseAdmin: () => ({
    storage: {
      from: () => ({
        upload: uploadMock,
        download: downloadMock,
        createSignedUrl: createSignedUrlMock,
      }),
    },
  }),
}));
vi.mock("@/lib/security/upload-rate-limit", () => ({
  UploadRateLimitError: class UploadRateLimitError extends Error {
    constructor(
      readonly status: 400 | 429 | 500,
      message: string,
      readonly retryAfterSeconds?: number,
    ) {
      super(message);
      this.name = "UploadRateLimitError";
    }
  },
  enforceUploadRateLimit: vi.fn().mockResolvedValue(undefined),
}));

import { POST as uploadContent } from "@/app/api/content/upload/route";
import { GET as getContentImage } from "@/app/api/content/image/route";
import { POST as uploadKyc } from "@/app/api/kyc/upload/route";
import { GET as getKycImage } from "@/app/api/kyc/image/route";
import { POST as submitPromo } from "@/app/api/promo/submit/route";

const timeoutResponse = { error: "時間内に処理できませんでした" };

async function image(name: string): Promise<File> {
  const buffer = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 24, g: 80, b: 160 },
    },
  }).png().toBuffer();
  return new File([Uint8Array.from(buffer)], name, { type: "image/png" });
}

function uploadRequest(form: FormData): Request {
  return new Request("https://example.test/api/upload", {
    method: "POST",
    body: form,
  });
}

function futureDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

beforeEach(() => {
  vi.clearAllMocks();
  uploadMock.mockResolvedValue({ data: null, error: timeoutError });
  removeStorageObjectsMock.mockResolvedValue(true);
  downloadMock.mockResolvedValue({ data: null, error: timeoutError });
  createSignedUrlMock.mockResolvedValue({ data: null, error: timeoutError });
  countryFindFirstMock.mockResolvedValue({ id: "country-1" });
  contentFindFirstMock.mockResolvedValue({
    id: "promo-1",
    targetAllRooms: true,
    targetRoomIds: [],
  });
  promoFindFirstMock.mockResolvedValue(null);
});

describe("Storage route timeout responses", () => {
  test("content uploadは504固定文言を返す", async () => {
    const form = new FormData();
    form.set("image", await image("content.png"));

    const response = await uploadContent(uploadRequest(form) as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
    expect(removeStorageObjectsMock).toHaveBeenCalledExactlyOnceWith([uploadMock.mock.calls[0][0]]);
  });

  test("KYC uploadは504固定文言を返しDB行を作らない", async () => {
    const form = new FormData();
    form.set("passport", await image("passport.png"));

    const response = await uploadKyc(uploadRequest(form) as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
    expect(kycCreateMock).not.toHaveBeenCalled();
    expect(removeStorageObjectsMock).toHaveBeenCalledExactlyOnceWith([uploadMock.mock.calls[0][0]]);
  });

  test("KYC selfieの2番目upload timeoutも504固定文言でDB行を作らない", async () => {
    uploadMock
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ data: null, error: timeoutError });
    const form = new FormData();
    form.set("passport", await image("passport.png"));
    form.set("selfie", await image("selfie.png"));

    const response = await uploadKyc(uploadRequest(form) as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([
      expect.stringMatching(/-passport\.png$/),
    ]);
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([uploadMock.mock.calls[1][0]]);
    expect(removeStorageObjectsMock).toHaveBeenCalledTimes(2);
    expect(kycCreateMock).not.toHaveBeenCalled();
  });

  test("promo uploadは504固定文言を返す", async () => {
    const form = new FormData();
    form.set("realName", "TARO YAMADA");
    form.set("promotionId", "promo-1");
    form.set("consents", JSON.stringify(["promo_terms"]));
    form.set("countryId", "country-1");
    form.set("visitStartDate", futureDate(1));
    form.set("visitEndDate", futureDate(2));
    form.set("passport", await image("passport.png"));
    form.set("flight", await image("flight.png"));

    const response = await submitPromo(uploadRequest(form) as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
    expect(removeStorageObjectsMock).toHaveBeenCalledExactlyOnceWith([uploadMock.mock.calls[0][0]]);
  });

  test("promo flightの2番目upload timeoutも504固定文言でDB transactionへ進まない", async () => {
    uploadMock
      .mockResolvedValueOnce({ data: {}, error: null })
      .mockResolvedValueOnce({ data: null, error: timeoutError });
    const form = new FormData();
    form.set("realName", "TARO YAMADA");
    form.set("promotionId", "promo-1");
    form.set("consents", JSON.stringify(["promo_terms"]));
    form.set("countryId", "country-1");
    form.set("visitStartDate", futureDate(1));
    form.set("visitEndDate", futureDate(2));
    form.set("passport", await image("passport.png"));
    form.set("flight", await image("flight.png"));

    const response = await submitPromo(uploadRequest(form) as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([
      expect.stringMatching(/-passport\.png$/),
    ]);
    expect(removeStorageObjectsMock).toHaveBeenCalledWith([uploadMock.mock.calls[1][0]]);
    expect(removeStorageObjectsMock).toHaveBeenCalledTimes(2);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  test("content downloadは404へ潰さず504固定文言を返す", async () => {
    const response = await getContentImage({
      nextUrl: new URL("https://example.test/api/content/image?key=content/admin-1/file.png"),
    } as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
  });

  test("KYC signed URLは504固定文言を返す", async () => {
    const response = await getKycImage({
      nextUrl: new URL("https://example.test/api/kyc/image?key=player-1/passport.png"),
    } as never);

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual(timeoutResponse);
  });
});
