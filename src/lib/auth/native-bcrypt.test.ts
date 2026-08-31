import { describe, expect, test } from "vitest"
import { comparePassword, hashPassword } from "./native-bcrypt"

const PREVIOUS_BCRYPTJS_HASH =
  "$2b$12$.0XfWKkKleTE7521DLdgru5rhApNkxRrAe3.acvgQyzdqMob8F8Ce"

describe("native bcrypt compatibility", () => {
  test("旧pure-JS実装で生成済みのcost 12 hashを検証できる", async () => {
    await expect(
      comparePassword("poker-rakeback-login-dummy", PREVIOUS_BCRYPTJS_HASH),
    ).resolves.toBe(true)
    await expect(
      comparePassword("wrong-password", PREVIOUS_BCRYPTJS_HASH),
    ).resolves.toBe(false)
  })

  test("新規hashもcost 12を維持しnative compareで検証できる", async () => {
    const hash = await hashPassword("new-password", 12)

    expect(hash).toMatch(/^\$2[ab]\$12\$.{53}$/)
    await expect(comparePassword("new-password", hash)).resolves.toBe(true)
  })
})
