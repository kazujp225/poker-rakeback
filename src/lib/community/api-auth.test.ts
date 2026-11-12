import { describe, expect, test } from "vitest"
import { authenticateCommunityApi } from "./api-auth"

const KEY_A = "a".repeat(40)
const KEY_B = "b".repeat(40)

function headers(authorization?: string): Headers {
  return new Headers(authorization === undefined ? {} : { authorization })
}

describe("コミュニティ連携APIのキー認証", () => {
  test("設定したキーを Bearer で送ると通り、キーごとに別の識別子を返す", () => {
    const a = authenticateCommunityApi(headers(`Bearer ${KEY_A}`), `${KEY_A},${KEY_B}`)
    const b = authenticateCommunityApi(headers(`Bearer ${KEY_B}`), `${KEY_A}, ${KEY_B}`)
    expect(a).toMatchObject({ ok: true })
    expect(b).toMatchObject({ ok: true })
    if (!a.ok || !b.ok) throw new Error("unreachable")
    expect(a.keyHash).toMatch(/^[a-f0-9]{64}$/)
    expect(a.keyHash).not.toBe(b.keyHash)
    expect(a.keyHash).not.toContain(KEY_A)
  })

  test("キーが無い・違う・形式が違うリクエストは拒否する", () => {
    for (const value of [undefined, "", KEY_A, `Basic ${KEY_A}`, `bearer ${KEY_A}`, `Bearer ${KEY_B}`, `Bearer ${KEY_A} x`, `Bearer ${KEY_A.slice(0, 39)}`, `Bearer ${"a".repeat(300)}`]) {
      expect(authenticateCommunityApi(headers(value), KEY_A)).toEqual({ ok: false, reason: "unauthorized" })
    }
  })

  test("キーが未設定、または短すぎるキーしか無いときは誰も通さない", () => {
    for (const configured of [undefined, "", " , ", "short-key"]) {
      expect(authenticateCommunityApi(headers(`Bearer ${KEY_A}`), configured)).toEqual({ ok: false, reason: "not_configured" })
      expect(authenticateCommunityApi(headers("Bearer short-key"), configured)).toEqual({ ok: false, reason: "not_configured" })
    }
  })
})
