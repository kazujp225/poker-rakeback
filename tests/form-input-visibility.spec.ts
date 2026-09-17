import { expect, test, type Page } from "@playwright/test"

import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser } from "./e2e-helpers"

// 回帰対象: theme.ts の BORDER が transparent のまま入力欄の枠色に使われ、
// inputCls も面/枠のトークンを持たなかったため、入力欄が完全に見えなくなっていた。
// 「自分の面が背後の面と違う」か「不透明な枠がある」のどちらかを、両配色で必ず満たす。

const CONTROL_SELECTOR =
  "input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea, select"

type ControlReport = {
  id: string
  background: string
  backdrop: string
  canvas: string
  borderColor: string
  borderWidth: number
  visible: boolean
}

async function inspectControls(page: Page): Promise<ControlReport[]> {
  return page.evaluate((selector) => {
    const rgba = (value: string): number[] => {
      const channels = value.match(/[\d.]+/g)?.map(Number) ?? []
      if (value === "transparent" || channels.length === 0) return [0, 0, 0, 0]
      if (value.startsWith("color(srgb "))
        return channels.map((channel, index) => (index < 3 ? channel * 255 : channel))
      return [channels[0], channels[1], channels[2], channels[3] ?? 1]
    }
    // 半透明の面は祖先と合成して実効色を出す（祖先と同じなら「見えない」）。
    const composite = (node: Element): number[] => {
      const chain: Element[] = []
      for (let element: Element | null = node; element; element = element.parentElement) chain.unshift(element)
      let result = [255, 255, 255]
      for (const element of chain) {
        const layer = rgba(getComputedStyle(element).backgroundColor)
        const alpha = layer[3] ?? 1
        result = result.map((value, index) => layer[index] * alpha + value * (1 - alpha))
      }
      return result
    }

    const show = (rgb: number[]) => `rgb(${rgb.map((value) => Math.round(value)).join(", ")})`
    const canvas = composite(document.body)

    return [...document.querySelectorAll(selector)]
      .filter((node) => {
        const bounds = node.getBoundingClientRect()
        return bounds.width > 0 && bounds.height > 0
      })
      .map((node) => {
        const style = getComputedStyle(node)
        const background = composite(node)
        // 直後ろの面と比べる。キャンバスと比べると、わずかに色を乗せたカード
        // (rgba(...,0.02) など) の上に透明な入力欄が乗っていても「違う色」と
        // 判定されてしまい、まさに今回のバグを取り逃がす。
        const backdrop = node.parentElement ? composite(node.parentElement) : canvas
        const borderColor = rgba(style.borderTopColor)
        const borderWidth = parseFloat(style.borderTopWidth) || 0
        const hasSurface = background.some((value, index) => Math.abs(value - backdrop[index]) >= 3)
        const hasBorder = borderWidth > 0 && (borderColor[3] ?? 1) > 0
        return {
          id: node.id || node.getAttribute("name") || node.tagName.toLowerCase(),
          background: show(background),
          backdrop: show(backdrop),
          canvas: show(canvas),
          borderColor: style.borderTopColor,
          borderWidth,
          visible: hasSurface || hasBorder,
        }
      })
  }, CONTROL_SELECTOR)
}

async function expectVisibleControls(page: Page, label: string, minimum: number): Promise<void> {
  await expect
    .poll(async () => (await inspectControls(page)).length, { message: `${label}: 入力欄が描画されない` })
    .toBeGreaterThanOrEqual(minimum)
  const controls = await inspectControls(page)
  const invisible = controls.filter((control) => !control.visible)
  expect(
    invisible,
    `${label}: 面も枠も無い入力欄 ${JSON.stringify(invisible)}`,
  ).toEqual([])
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme}: 全ページの入力欄が面か枠で視認できる`, async ({ page }) => {
    // 1テストで5ルート+2ログインを回る。next dev は初回アクセス時にルートを
    // その場でコンパイルするため、既定の30秒/90秒では初回コンパイル分で落ちる。
    test.setTimeout(240_000)
    page.setDefaultNavigationTimeout(90_000)
    await blockExternalBrowserRequests(page)
    // WebKit では dev 用 HMR の再読み込みが公開ページの遷移を中断するため、ログイン前から遮断する。
    await disableDevelopmentReloads(page)
    await page.emulateMedia({ colorScheme })

    const promotionId = E2E_IDS.contentItem[0]

    // 公開ページ（ログイン不要）
    await page.goto("/forgot-password")
    await expect(page.locator("#reset-email")).toBeVisible()
    await expectVisibleControls(page, `${colorScheme} /forgot-password`, 1)

    await page.goto(`/promotions/${promotionId}/contact`)
    await expect(page.locator("#contact-message")).toBeVisible()
    await expectVisibleControls(page, `${colorScheme} /promotions/[id]/contact`, 3)
    // 狭幅（sm 未満、フォームが p-0）ではラベル・入力がフォーム左端と揃う。sm 以上は p-6 の余白があるため対象外。
    if ((page.viewportSize()?.width ?? 1440) < 640) {
      const formBox = (await page.locator("form").first().boundingBox())!
      for (const selector of ['label[for="contact-name"]', "#contact-name", "#contact-message"]) {
        const box = (await page.locator(selector).boundingBox())!
        expect(Math.abs(box.x - formBox.x), `${selector} がフォーム左端とずれている`).toBeLessThanOrEqual(1)
      }
    }

    // 申込済みでないプレイヤーで特典申込フォームを開く
    await loginAsQaUser(page, e2eEmail(E2E_IDS.player[0]))
    await page.waitForURL(/\/player\/home/)
    await page.goto(`/player/promotions/${promotionId}/apply`)
    await expect(page.locator("#promo-entry-name")).toBeVisible()
    await expectVisibleControls(page, `${colorScheme} /player/promotions/[id]/apply`, 4)

    // 承認済み特典を持つプレイヤーで登録情報と来店予定を開く
    await loginAsQaUser(page, e2eEmail(E2E_IDS.player[1]))
    await page.waitForURL(/\/player\/home/)

    await page.goto("/player/profile/registration")
    await expect(page.locator("#registration-dob")).toBeVisible()
    await expectVisibleControls(page, `${colorScheme} /player/profile/registration`, 7)

    // 訪問予定の変更フォームは確認中の申込にだけ出る（承認済みはサーバーが変更を受け付けない）
    await loginAsQaUser(page, e2eEmail(E2E_IDS.player[3]))
    await page.waitForURL(/\/player\/home/)
    await page.goto("/player/availability")
    await expect(page.locator(`#promo-visit-start-${E2E_IDS.promoApplication[1]}`)).toBeVisible()
    await expectVisibleControls(page, `${colorScheme} /player/availability`, 2)
  })
}

// 送信ボタンの位置はプロモ本文の長さに依存するので、配色ループとは切り離し、
// 詰めた対象であるモバイル幅・固定シードのプロモだけで見る。ボタン上端が
// ファーストビュー+40px 以内なら「ほぼ最初の画面で送信できる」とみなす。
test("モバイル幅では問い合わせフォームの送信ボタンがほぼファーストビューに入る", async ({ page }) => {
  const viewport = page.viewportSize()!
  test.skip(viewport.width > 500, "モバイル幅のプロジェクトのみ")
  test.setTimeout(120_000)
  page.setDefaultNavigationTimeout(90_000)
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)

  await page.goto(`/promotions/${E2E_IDS.contentItem[0]}/contact`)
  await expect(page.locator("#contact-message")).toBeVisible()

  const submitBox = (await page.getByRole("button", { name: /送信/ }).boundingBox())!
  // ボタンの上端がビューポート内（少なくとも 24px 見えている）＝スクロールなしで押せる
  expect(
    submitBox.y + 24,
    `送信ボタンがファーストビュー(${viewport.height}px)に入っていない (top=${Math.round(submitBox.y)})`,
  ).toBeLessThanOrEqual(viewport.height)
})
