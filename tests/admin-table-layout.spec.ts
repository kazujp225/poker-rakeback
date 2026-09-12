import { expect, test, type Page } from "@playwright/test"

import {
  E2E_IDS,
  blockExternalBrowserRequests,
  e2eEmail,
  loginAsQaUser,
} from "./e2e-helpers"

/**
 * 管理コンソールの一覧表レイアウト契約。
 *
 * 本番スクリーンショットで見つかった崩れを再現・防止する:
 *  - 見出しが1文字ずつ縦積みになる (overflow-wrap:anywhere + 列幅不足)
 *  - 表がシェルより広く、sticky な操作列が隣の列を覆って読めない
 *  - カード表示で sr-only の説明文がラベルとして見えてしまう
 *  - 100dvh のコンソール枠の外側ドキュメントだけが伸びる
 */

const ADMIN_EMAIL = e2eEmail(E2E_IDS.admin[0])
const DESKTOP = { width: 1440, height: 900 }
const MOBILE = { width: 412, height: 915 }

test.use({
  viewport: DESKTOP,
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
})

type HeaderMetric = {
  text: string
  lines: number
  words: number
  height: number
  lineHeight: number
}

type TableMetrics = {
  headers: HeaderMetric[]
  horizontalOverflow: number
  coveredCells: { label: string; right: number; actionLeft: number }[]
}

async function signInAsAdmin(page: Page, locale: string): Promise<void> {
  await blockExternalBrowserRequests(page)
  await page.addInitScript((value) => {
    try {
      window.localStorage.setItem("locale", value)
    } catch {
      // private mode 等。既定ロケールのままで構わない
    }
  }, locale)
  await loginAsQaUser(page, ADMIN_EMAIL)
  await page.waitForURL(/\/admin\/dashboard/)
}

async function openAdminTable(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await expect(page.locator("table.data-table-responsive").first()).toBeVisible()
}

async function readTableMetrics(page: Page): Promise<TableMetrics> {
  return page.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>("table.data-table-responsive")
    if (!table) throw new Error("data table is missing")
    const shell = table.closest<HTMLElement>(".data-table-shell")
    if (!shell) throw new Error("data table shell is missing")

    const headers = [...table.querySelectorAll<HTMLTableCellElement>("thead th")]
      // チェックボックス等のコントロールを含む見出しは行数で測れない
      .filter((th) => th.querySelector("input, select, textarea, .sr-only") === null)
      .map((th) => {
        const text = (th.textContent ?? "").trim()
        const range = document.createRange()
        range.selectNodeContents(th)
        return {
          text,
          lines: range.getClientRects().length,
          words: text.split(/\s+/).filter(Boolean).length,
          height: th.getBoundingClientRect().height,
          lineHeight: Number.parseFloat(getComputedStyle(th).lineHeight) || 16,
        }
      })
      .filter((header) => header.text.length > 0)

    // セルの中身が自分の列からはみ出して隣の列(や sticky な操作列)に重なっていないか
    const coveredCells: { label: string; right: number; actionLeft: number }[] = []
    for (const row of table.querySelectorAll<HTMLTableRowElement>("tbody tr")) {
      const cells = [...row.children] as HTMLTableCellElement[]
      if (cells.length < 2) continue
      for (let index = 0; index < cells.length - 1; index += 1) {
        const cell = cells[index]
        const neighbour = cells[index + 1].getBoundingClientRect()
        const sticky = cells[cells.length - 1].getBoundingClientRect()
        for (const content of cell.querySelectorAll<HTMLElement>(
          ".ui-status-tag, .data-table-cell-content",
        )) {
          const rect = content.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) continue
          const hits = (other: DOMRect) =>
            rect.right > other.left + 1 &&
            rect.left < other.right &&
            rect.bottom > other.top + 1 &&
            rect.top < other.bottom
          const blocker = hits(neighbour) ? neighbour : hits(sticky) ? sticky : null
          if (blocker) {
            coveredCells.push({
              label: cell.getAttribute("data-label") ?? String(index),
              right: Math.round(rect.right),
              actionLeft: Math.round(blocker.left),
            })
          }
        }
      }
    }

    return {
      headers,
      horizontalOverflow: shell.scrollWidth - shell.clientWidth,
      coveredCells,
    }
  })
}

function expectReadableHeaders(metrics: TableMetrics): void {
  // 3行を超える見出しは、列が文字幅まで潰れている証拠
  const tooTall = metrics.headers.filter(
    (header) => header.height >= header.lineHeight * 3 + 24,
  )
  expect(tooTall, "見出しセルが3行相当を超えて縦に伸びている").toEqual([])

  const stacked = metrics.headers.filter((header) => header.lines > 3)
  expect(stacked, "見出しが4行以上に折り返している").toEqual([])

  // 単語数より多い行に割れている = 語中で分断されている
  const brokenMidWord = metrics.headers.filter(
    (header) => header.lines > Math.max(header.words, 2),
  )
  expect(brokenMidWord, "見出しが語中で分断されている").toEqual([])
}

for (const path of ["/admin/content", "/admin/promo-applications"]) {
  test(`TC-ADM-TABLE-01 ${path}: enの見出しが1440pxで語中分断されない`, async ({ page }) => {
    await signInAsAdmin(page, "en")
    await openAdminTable(page, path)
    const metrics = await readTableMetrics(page)

    expect(metrics.headers.length).toBeGreaterThan(3)
    expectReadableHeaders(metrics)
  })
}

for (const path of ["/admin/session-corrections", "/admin/point-approvals"]) {
  for (const locale of ["ja", "en"]) {
    test(`TC-ADM-TABLE-02 ${path} (${locale}): 1440pxで表がシェルに収まり操作列が隣を覆わない`, async ({
      page,
    }) => {
      await signInAsAdmin(page, locale)
      await openAdminTable(page, path)
      const metrics = await readTableMetrics(page)

      expect(
        metrics.horizontalOverflow,
        "表がコンテンツ領域よりも広く、横スクロールの手がかりもない",
      ).toBeLessThanOrEqual(1)
      expect(
        metrics.coveredCells,
        "sticky な操作列がステータス/備考セルを覆っている",
      ).toEqual([])
      expectReadableHeaders(metrics)
    })
  }
}

test("TC-ADM-TABLE-03 /admin/point-approvals: カード表示のラベルにsr-only説明文が出ない", async ({
  page,
}) => {
  await signInAsAdmin(page, "ja")
  await page.setViewportSize(MOBILE)
  await openAdminTable(page, "/admin/point-approvals")

  const result = await page.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>("table.data-table-responsive")
    if (!table) throw new Error("data table is missing")
    const screenReaderOnly = [...table.querySelectorAll<HTMLElement>("thead .sr-only")].map(
      (element) => (element.textContent ?? "").trim(),
    )
    const labels = [...table.querySelectorAll<HTMLTableCellElement>("tbody td")]
      .map((cell) => cell.getAttribute("data-label") ?? "")
      .filter((label) => label.length > 0)
    return {
      labels,
      leaked: labels.filter((label) => screenReaderOnly.includes(label)),
    }
  })

  expect(result.labels.length).toBeGreaterThan(0)
  expect(result.leaked, "sr-only の説明文がカードのラベルとして表示されている").toEqual([])
})

const PLAYER_DETAIL_PATH = `/admin/players/${E2E_IDS.player[2]}`

for (const path of ["/admin/point-approvals", "/admin/dashboard", PLAYER_DETAIL_PATH]) {
  test(`TC-ADM-TABLE-04 ${path}: 412pxで外側ドキュメントが100dvh枠を超えない`, async ({ page }) => {
    await signInAsAdmin(page, "ja")
    await page.setViewportSize(MOBILE)
    await page.goto(path)
    await expect(page.locator(".admin-console-frame")).toBeVisible()
    await page.waitForFunction(
      () => !/読み込み中\.\.\./.test(document.body.innerText || ""),
      null,
      { timeout: 30_000 },
    ).catch(() => {})

    const overflow = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    )
    expect(overflow, "コンソール枠の外側に空白のスクロール領域ができている").toBeLessThanOrEqual(1)
  })
}

for (const width of [375, 393, 412]) {
  test(`TC-ADM-TABLE-05 ${width}px: 管理ヘッダーのブランド名が途中で切れない`, async ({ page }) => {
    await signInAsAdmin(page, "en")
    await page.setViewportSize({ width, height: 800 })
    await page.goto("/admin/dashboard")
    await expect(page.locator(".admin-console-frame")).toBeVisible()

    const brand = await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>(".admin-console-mobile-brand")
      const title = link?.querySelector<HTMLElement>(".admin-console-brand-title")
      if (!link || !title) return null
      return {
        accessibleName: link.getAttribute("aria-label") ?? "",
        display: getComputedStyle(title).display,
        clipped: title.scrollWidth - title.clientWidth,
      }
    })

    expect(brand).not.toBeNull()
    expect(brand!.accessibleName.length).toBeGreaterThan(0)
    if (brand!.display !== "none") {
      expect(brand!.clipped, "ブランド名が省略記号で切られている").toBeLessThanOrEqual(1)
    }
  })
}

for (const width of [1024, 1440]) {
  test(`TC-ADM-TABLE-05 /admin/dashboard (ja ${width}px): 登録ステータスの見出しとバッジが語中で折れない`, async ({ page }) => {
    await signInAsAdmin(page, "ja")
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator("table.dashboard-player-table, .dashboard-player-table table").first()).toBeVisible()
    const cells = await page.evaluate(() => [...document.querySelectorAll<HTMLTableElement>("table.data-table-responsive")]
      .filter((table) => table.tHead?.textContent?.includes("登録ステータス"))
      .flatMap((table) => [...table.querySelectorAll<HTMLElement>('th[data-column-kind="status"], td[data-column-kind="status"] .ui-status-tag')])
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const cell = (el.closest("th, td") ?? el).getBoundingClientRect()
        return {
          text: el.textContent?.trim(),
          lines: new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size,
          inside: el.getBoundingClientRect().right <= cell.right + 1,
        }
      }))
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of cells) expect(cell, `${width}px ${cell.text}`).toMatchObject({ lines: 1, inside: true })
  })
}
