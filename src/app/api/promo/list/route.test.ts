import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({ admin: vi.fn(), count: vi.fn(), applications: vi.fn(), content: vi.fn(), rooms: vi.fn(), sign: vi.fn() }));
vi.mock("@/lib/auth/require-role", () => ({ requireAdmin: mocks.admin }));
vi.mock("@/lib/db", () => ({ db: {
  promoApplication: { count: mocks.count, findMany: mocks.applications },
  contentItem: { findMany: mocks.content }, pokerRoom: { findMany: mocks.rooms },
} }));
vi.mock("@/lib/promo/document-urls", () => ({ createPromoDocumentUrlMap: mocks.sign }));
import { GET } from "./route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.admin.mockResolvedValue({ id: "admin" });
  mocks.count.mockResolvedValue(1);
  mocks.applications.mockResolvedValue([{
    id: "app", passportImageKey: "passport", flightTicketImageKey: "", promotion: null,
    shopApprovals: [], createdAt: new Date("2026-10-20T00:00:00Z"),
  }]);
  mocks.content.mockResolvedValue([]);
  mocks.sign.mockResolvedValue(new Map([["passport", "https://signed.example/passport"]]));
});

test("遅延モードは署名サービスを呼ばず、認可付き書類URLと未提出情報を返す", async () => {
  const response = await GET(new NextRequest("http://localhost/api/promo/list?documents=deferred"));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.records[0]).toMatchObject({
    passportImageUrl: "/api/promo/document?applicationId=app&type=passport",
    flightTicketImageUrl: "", hasPassport: true, hasFlightTicket: false,
  });
  expect(mocks.sign).not.toHaveBeenCalled();
});

test("既定の呼び出しは従来の署名URLを維持する", async () => {
  const body = await (await GET(new NextRequest("http://localhost/api/promo/list"))).json();
  expect(body.records[0].passportImageUrl).toBe("https://signed.example/passport");
  expect(mocks.sign).toHaveBeenCalledWith(["passport", ""]);
});

test("遅延モードでも管理者認可を必須とする", async () => {
  mocks.admin.mockRejectedValue(Object.assign(new Error("forbidden"), { name: "AuthError", statusCode: 403 }));
  expect((await GET(new NextRequest("http://localhost/api/promo/list?documents=deferred"))).status).toBe(403);
  expect(mocks.applications).not.toHaveBeenCalled();
  expect(mocks.sign).not.toHaveBeenCalled();
});
