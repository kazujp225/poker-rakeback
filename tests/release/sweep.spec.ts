import fs from "node:fs"
import path from "node:path"
import { test, type BrowserContext, type Page } from "@playwright/test"
import { authStatePath, type Role } from "./accounts"
import { DYNAMIC_PAGES, SCOPES, STATIC_PAGES, type DynamicPage } from "./pages"

const ENABLED = !!process.env.RELEASE_SWEEP
const ARTIFACT_ROOT = path.resolve(__dirname, "..", "artifacts", "release-sweep")
const LOCALES = ["ja", "en", "zh", "hk", "ko"] as const
const WEBKIT_LOCALES = new Set(["ja", "en"])
// RELEASE_SWEEP_LOCALES=ja,en のように絞り込む。未指定なら全 locale（narrow-* は ja のみ）
const LOCALE_FILTER = process.env.RELEASE_SWEEP_LOCALES?.split(",")
  .map((l) => l.trim())
  .filter(Boolean)
// admin は .admin-console-main の中でスクロールし document は伸びないため、fullPage でも
// 1 画面分しか写らない。計測後・撮影前にだけ高さ制限を外してページ全体を撮る。
const ADMIN_UNCLIP_CSS =
  "html, body, .admin-console-shell, .admin-console-frame, .admin-console-layout, .admin-console-main" +
  " { height: auto !important; max-height: none !important; overflow: visible !important; }"
const CONSOLE_NOISE = /favicon|Download the React DevTools|third-party cookie/i
const MAX_LINK_CHECKS = 60
const SETTLE_MS = 800

type Bucket = {
  consoleErrors: string[]
  consoleWarnings: string[]
  httpErrors: { url: string; status: number }[]
  requestFailures: { url: string; failure: string }[]
  pageErrors: string[]
}

const emptyBucket = (): Bucket => ({
  consoleErrors: [],
  consoleWarnings: [],
  httpErrors: [],
  requestFailures: [],
  pageErrors: [],
})

function slugify(p: string): string {
  const cleaned = p.replace(/^\//, "").replace(/[^A-Za-z0-9/_-]/g, "-")
  return cleaned === "" ? "root" : cleaned.replace(/\//g, "_")
}

/** 同一オリジンの a[href] を path+search に正規化して返す */
async function collectLinks(page: Page, host: string): Promise<string[]> {
  const hrefs = await page.evaluate(() =>
    Array.from(document.querySelectorAll("a[href]")).map((a) => (a as HTMLAnchorElement).href),
  )
  const out: string[] = []
  for (const href of hrefs) {
    try {
      const url = new URL(href)
      if (url.host !== host) continue
      if (url.protocol !== "http:" && url.protocol !== "https:") continue
      out.push(url.pathname + url.search)
    } catch {
      // 解析できない href は無視
    }
  }
  return out
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle").catch(() => {})
  await page.waitForTimeout(SETTLE_MS)
  await page.evaluate(() => document.fonts.ready.then(() => undefined)).catch(() => {})
}

/** 動的ルートを "from" ページのリンクから 1 件だけ発見する */
async function discover(
  page: Page,
  host: string,
  entries: DynamicPage[],
): Promise<string[]> {
  const cache = new Map<string, string[]>()
  const found: string[] = []
  for (const entry of entries) {
    try {
      let links = cache.get(entry.from)
      if (!links) {
        await page.goto(entry.from, { waitUntil: "domcontentloaded" })
        await page.waitForLoadState("networkidle").catch(() => {})
        links = await collectLinks(page, host)
        cache.set(entry.from, links)
      }
      const hit = links.find((l) => entry.pattern.test(l))
      if (hit) found.push(entry.derive ? entry.derive(hit) : hit)
    } catch {
      // 発見できないルートは静かにスキップ
    }
  }
  return found
}

function measure(page: Page, locale: string) {
  return page.evaluate((loc: string) => {
    const clientWidth = document.documentElement.clientWidth
    const desc = (el: Element): string => {
      const id = el.id ? `#${el.id}` : ""
      const cls = Array.from(el.classList)
        .slice(0, 2)
        .map((c) => `.${c}`)
        .join("")
      const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)
      return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ""}`
    }
    const isVisible = (el: Element): boolean => {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return false
      const s = getComputedStyle(el)
      return s.visibility !== "hidden" && s.display !== "none"
    }

    const all = Array.from(document.querySelectorAll("*")).filter(
      (el) => el.tagName !== "HTML" && el.tagName !== "BODY",
    )

    const overflowing: { desc: string; right: number; left: number; width: number }[] = []
    const clipped: { desc: string; scrollWidth: number; clientWidth: number; ellipsis: boolean }[] = []
    for (const el of all) {
      if (!isVisible(el)) continue
      const r = el.getBoundingClientRect()
      if (r.right > clientWidth + 1 || r.left < -1) {
        overflowing.push({
          desc: desc(el),
          right: Math.round(r.right),
          left: Math.round(r.left),
          width: Math.round(r.width),
        })
      }
      const hasDirectText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "",
      )
      if (!hasDirectText) continue
      const s = getComputedStyle(el)
      if (s.overflowX === "visible") continue
      if (el.scrollWidth > el.clientWidth + 2) {
        clipped.push({
          desc: desc(el),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          ellipsis: s.textOverflow === "ellipsis",
        })
      }
    }

    const tapSelector =
      "a[href], button, [role=button], input[type=submit], input[type=button], input[type=checkbox], input[type=radio], select"
    const smallTapTargets: { desc: string; w: number; h: number }[] = []
    let tapCount24 = 0
    let tapCount44 = 0
    for (const el of Array.from(document.querySelectorAll(tapSelector))) {
      if (!isVisible(el)) continue
      const r = el.getBoundingClientRect()
      if (r.width < 44 || r.height < 44) tapCount44 += 1
      if (r.width < 24 || r.height < 24) {
        tapCount24 += 1
        if (smallTapTargets.length < 8) {
          smallTapTargets.push({ desc: desc(el), w: Math.round(r.width), h: Math.round(r.height) })
        }
      }
    }

    const untranslated: string[] = []
    let untranslatedCount = 0
    if (loc !== "ja") {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      let node = walker.nextNode()
      while (node) {
        const text = (node.textContent ?? "").trim()
        const parent = node.parentElement
        if (
          text !== "" &&
          parent &&
          !parent.closest("script,style,noscript,[data-no-translate]") &&
          /[぀-ヿ]/.test(text)
        ) {
          untranslatedCount += 1
          if (untranslated.length < 10) untranslated.push(text.slice(0, 60))
        }
        node = walker.nextNode()
      }
    }

    const h1 = document.querySelector("h1")
    return {
      finalPath: location.pathname + location.search,
      lang: document.documentElement.lang,
      title: document.title,
      h1: h1 ? (h1.textContent ?? "").trim() : null,
      docScrollWidth: document.documentElement.scrollWidth,
      docClientWidth: clientWidth,
      horizontalOverflow: document.documentElement.scrollWidth > clientWidth + 1,
      overflowingElements: overflowing.slice(0, 8),
      overflowingCount: overflowing.length,
      clippedText: clipped.slice(0, 8),
      clippedCount: clipped.length,
      smallTapTargets,
      tapCount24,
      tapCount44,
      untranslated,
      untranslatedCount,
      bodyTextLength: (document.body.innerText ?? "").length,
    }
  }, locale)
}

for (const scope of SCOPES) {
  const statePath = scope === "public" ? null : authStatePath(scope as Role)

  // tests/ 配下にあるため既定の e2e config にも収集される。sweep config 以外では
  // フィクスチャを起動せずに skip する。
  const describeScope = ENABLED ? test.describe : test.describe.skip

  describeScope(`release-sweep ${scope}`, () => {
    for (const locale of LOCALES) {
      test(`sweep ${scope} ${locale}`, async ({ browser, contextOptions }, testInfo) => {
        test.skip(
          testInfo.project.name === "mobile-webkit" && !WEBKIT_LOCALES.has(locale),
          "mobile-webkit は ja/en のみ",
        )
        const allowedLocales: readonly string[] =
          LOCALE_FILTER ?? (testInfo.project.name.startsWith("narrow-") ? ["ja"] : LOCALES)
        test.skip(!allowedLocales.includes(locale), `locale ${locale} は対象外 (RELEASE_SWEEP_LOCALES)`)
        // 認証ステートは setup プロジェクトが書き出すので、収集時ではなく実行時に確認する
        test.skip(
          statePath !== null && !fs.existsSync(statePath),
          `認証ステートがありません: ${statePath} (auth.setup を先に実行)`,
        )

        const baseURL = testInfo.project.use.baseURL
        if (!baseURL) throw new Error("baseURL is not configured")
        const host = new URL(baseURL).host
        const outDir = path.join(ARTIFACT_ROOT, testInfo.project.name, scope, locale)
        fs.mkdirSync(outDir, { recursive: true })

        // contextOptions がプロジェクトの device / viewport 設定を持っている
        const context = await browser.newContext({
          ...contextOptions,
          ...(statePath ? { storageState: statePath } : {}),
        })
        try {
          const page = await context.newPage()
          await context.addInitScript((l: string) => {
            try {
              localStorage.setItem("locale", l)
            } catch {
              // storage が使えない場合はデフォルト locale のまま
            }
          }, locale)

          let bucket = emptyBucket()
          page.on("pageerror", (err) => bucket.pageErrors.push(err.message))
          page.on("console", (msg) => {
            const type = msg.type()
            if (type !== "error" && type !== "warning") return
            const text = msg.text()
            if (CONSOLE_NOISE.test(text)) return
            if (type === "error") bucket.consoleErrors.push(text)
            else bucket.consoleWarnings.push(text)
          })
          page.on("response", (res) => {
            try {
              if (new URL(res.url()).host !== host) return
            } catch {
              return
            }
            if (res.status() >= 400) bucket.httpErrors.push({ url: res.url(), status: res.status() })
          })
          page.on("requestfailed", (req) => {
            try {
              if (new URL(req.url()).host !== host) return
            } catch {
              return
            }
            const failure = req.failure()?.errorText ?? "unknown"
            // Next.js の RSC プリフェッチは遷移時に必ず中断されるので障害ではない
            if (failure === "net::ERR_ABORTED" && req.url().includes("_rsc=")) return
            bucket.requestFailures.push({ url: req.url(), failure })
          })

          const dynamicPaths = await discover(
            page,
            host,
            DYNAMIC_PAGES.filter((d) => d.scope === scope),
          )
          const targets = [...new Set([...STATIC_PAGES[scope], ...dynamicPaths])]

          const visited = new Set<string>()
          const links = new Set<string>()

          for (const target of targets) {
            bucket = emptyBucket()
            visited.add(target)
            const slug = slugify(target)
            const screenshotRel = path.join(testInfo.project.name, scope, locale, `${slug}.png`)
            const started = Date.now()
            let status: number | null = null
            let metrics: Awaited<ReturnType<typeof measure>> | null = null
            let error: string | undefined

            try {
              const response = await page.goto(target, { waitUntil: "domcontentloaded" })
              status = response?.status() ?? null
              await settle(page)
              metrics = await measure(page, locale)
              if (scope === "admin") await page.addStyleTag({ content: ADMIN_UNCLIP_CSS })
              await page.screenshot({
                path: path.join(ARTIFACT_ROOT, screenshotRel),
                fullPage: true,
                animations: "disabled",
                caret: "hide",
              })
              for (const link of await collectLinks(page, host)) links.add(link)
            } catch (err) {
              error = err instanceof Error ? err.message : String(err)
            }

            const record = {
              project: testInfo.project.name,
              scope,
              locale,
              path: target,
              finalPath: metrics?.finalPath ?? null,
              redirectedToLogin: (metrics?.finalPath ?? "").startsWith("/login"),
              status,
              durationMs: Date.now() - started,
              consoleErrors: bucket.consoleErrors,
              consoleWarnings: bucket.consoleWarnings,
              httpErrors: bucket.httpErrors,
              requestFailures: bucket.requestFailures,
              pageErrors: bucket.pageErrors,
              metrics,
              screenshot: screenshotRel,
              ...(error ? { error } : {}),
            }
            fs.writeFileSync(path.join(outDir, `${slug}.json`), JSON.stringify(record, null, 2))

            console.log(
              `[${scope}/${locale}] ${target} → ${record.finalPath ?? "-"} status=${status ?? "-"}` +
                ` err=${error ? "1" : "0"} http=${bucket.httpErrors.length}` +
                ` overflow=${metrics ? `${metrics.horizontalOverflow ? "Y" : "N"}/${metrics.overflowingCount}` : "-"}` +
                ` clipped=${metrics?.clippedCount ?? "-"} untranslated=${metrics?.untranslatedCount ?? "-"}`,
            )
          }

          await writeLinkFindings(context, outDir, links, visited)
        } finally {
          await context.close()
        }
      })
    }
  })
}

/** 未訪問リンクの GET チェック（リンク切れ / 認証ゲート検出） */
async function writeLinkFindings(
  context: BrowserContext,
  outDir: string,
  links: Set<string>,
  visited: Set<string>,
): Promise<void> {
  const candidates = [...links]
    .filter((l) => !visited.has(l) && !l.startsWith("/api/") && !/^(mailto|tel):/i.test(l))
    .slice(0, MAX_LINK_CHECKS)

  const findings: { path: string; status: number; finalUrl: string }[] = []
  for (const link of candidates) {
    try {
      const res = await context.request.get(link, { maxRedirects: 5 })
      const finalUrl = res.url()
      if (res.status() >= 400 || finalUrl.includes("/login")) {
        findings.push({ path: link, status: res.status(), finalUrl })
      }
    } catch (err) {
      findings.push({ path: link, status: 0, finalUrl: err instanceof Error ? err.message : String(err) })
    }
  }
  fs.writeFileSync(
    path.join(outDir, "_links.json"),
    JSON.stringify({ checked: candidates.length, total: links.size, findings }, null, 2),
  )
}
