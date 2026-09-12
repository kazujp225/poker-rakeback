import fs from "node:fs"
import path from "node:path"
import { test as setup } from "@playwright/test"
import { HOME, ROLES, authStatePath, credentials } from "./accounts"

for (const role of ROLES) {
  setup(`authenticate ${role}`, async ({ page, context }) => {
    setup.skip(!!process.env.RELEASE_SKIP_AUTH, "RELEASE_SKIP_AUTH=1 のため認証をスキップ")

    const { email, password } = credentials(role)
    await page.goto("/login")
    await page.fill("#login-email", email)
    await page.fill("#login-password", password)
    await page.click("button[type=submit]")
    await page.waitForURL(`**${HOME[role]}`)

    const statePath = authStatePath(role)
    fs.mkdirSync(path.dirname(statePath), { recursive: true })
    await context.storageState({ path: statePath })
  })
}
