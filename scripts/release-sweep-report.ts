import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const SWEEP_DIR = path.join(ROOT, "tests", "artifacts", "release-sweep")

type Metrics = {
  finalPath: string
  lang: string
  title: string
  h1: string | null
  docScrollWidth: number
  docClientWidth: number
  horizontalOverflow: boolean
  overflowingElements: { desc: string; right: number; left: number; width: number }[]
  overflowingCount: number
  clippedText: { desc: string; scrollWidth: number; clientWidth: number; ellipsis: boolean }[]
  clippedCount: number
  smallTapTargets: { desc: string; w: number; h: number }[]
  tapCount24: number
  tapCount44: number
  untranslated: string[]
  untranslatedCount: number
  bodyTextLength: number
}

type Record_ = {
  project: string
  scope: string
  locale: string
  path: string
  finalPath: string | null
  redirectedToLogin: boolean
  status: number | null
  durationMs: number
  consoleErrors: string[]
  consoleWarnings: string[]
  httpErrors: { url: string; status: number }[]
  requestFailures: { url: string; failure: string }[]
  pageErrors: string[]
  metrics: Metrics | null
  screenshot: string
  error?: string
}

type LinkFile = {
  file: string
  checked: number
  total: number
  findings: { path: string; status: number; finalUrl: string }[]
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return walk(full)
    return entry.isFile() && entry.name.endsWith(".json") ? [full] : []
  })
}

const records: Record_[] = []
const linkFiles: LinkFile[] = []

for (const file of walk(SWEEP_DIR)) {
  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"))
  } catch (error) {
    // 中断されたスイープの書きかけ JSON は集計から外す（どのファイルかを示して続行）
    console.warn(`skip broken record: ${path.relative(SWEEP_DIR, file)} (${error instanceof Error ? error.message : String(error)})`)
    continue
  }
  if (path.basename(file) === "_links.json") {
    linkFiles.push({ file: path.relative(SWEEP_DIR, file), ...(parsed as object) })
  } else {
    records.push(parsed as Record_)
  }
}

if (records.length === 0) {
  console.error(`No sweep results found under ${SWEEP_DIR}. Run the sweep first.`)
  process.exit(1)
}

records.sort(
  (a, b) =>
    a.project.localeCompare(b.project) ||
    a.scope.localeCompare(b.scope) ||
    a.path.localeCompare(b.path) ||
    a.locale.localeCompare(b.locale),
)

// ---- summary.md ----------------------------------------------------------
const projects = [...new Set(records.map((r) => r.project))]
const summary: string[] = ["# Release sweep summary", ""]
for (const project of projects) {
  summary.push(`## ${project}`, "")
  summary.push(
    "| path | scope | locale | status | final | consoleErr | httpErr | hOverflow | overflowEls | clipped | tap<24 | untranslated | ms | screenshot |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  )
  for (const r of records.filter((x) => x.project === project)) {
    const m = r.metrics
    summary.push(
      `| ${r.path} | ${r.scope} | ${r.locale} | ${r.status ?? "-"} | ${r.finalPath ?? "-"} |` +
        ` ${r.consoleErrors.length} | ${r.httpErrors.length} | ${m ? (m.horizontalOverflow ? "YES" : "no") : "-"} |` +
        ` ${m?.overflowingCount ?? "-"} | ${m?.clippedCount ?? "-"} | ${m?.tapCount24 ?? "-"} |` +
        ` ${m?.untranslatedCount ?? "-"} | ${r.durationMs} | [png](${r.screenshot}) |`,
    )
  }
  summary.push("")
}
fs.writeFileSync(path.join(SWEEP_DIR, "summary.md"), summary.join("\n"))

// ---- findings.md ---------------------------------------------------------
const nonEllipsisClipped = (r: Record_) => (r.metrics?.clippedText ?? []).filter((c) => !c.ellipsis)

function isFinding(r: Record_): boolean {
  const m = r.metrics
  return Boolean(
    r.error ||
      r.pageErrors.length ||
      r.consoleErrors.length ||
      r.httpErrors.length ||
      r.requestFailures.length ||
      m?.horizontalOverflow ||
      (m?.overflowingCount ?? 0) > 0 ||
      nonEllipsisClipped(r).length > 0 ||
      (m?.untranslatedCount ?? 0) > 0 ||
      (r.redirectedToLogin && r.scope !== "public") ||
      (r.status ?? 0) >= 400,
  )
}

const flagged = records.filter(isFinding)
const byPath = new Map<string, Record_[]>()
for (const r of flagged) {
  const list = byPath.get(r.path) ?? []
  list.push(r)
  byPath.set(r.path, list)
}

const findings: string[] = ["# Release sweep findings", ""]
if (flagged.length === 0) findings.push("(no findings)", "")
for (const [p, group] of [...byPath.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  findings.push(`## ${p}`, "")
  for (const r of group) {
    findings.push(`### ${r.project} / ${r.scope} / ${r.locale} — status ${r.status ?? "-"} → ${r.finalPath ?? "-"}`)
    if (r.error) findings.push(`- error: ${r.error}`)
    if (r.redirectedToLogin && r.scope !== "public") findings.push("- redirected to /login (auth lost?)")
    for (const e of r.pageErrors) findings.push(`- pageerror: ${e}`)
    for (const e of r.consoleErrors) findings.push(`- console.error: ${e}`)
    for (const e of r.httpErrors) findings.push(`- http ${e.status}: ${e.url}`)
    for (const e of r.requestFailures) findings.push(`- requestfailed: ${e.url} (${e.failure})`)
    const m = r.metrics
    if (m?.horizontalOverflow) findings.push(`- horizontal overflow: ${m.docScrollWidth ?? "?"} > ${m.docClientWidth ?? "?"}`)
    if (m && m.overflowingCount > 0) {
      findings.push(`- overflowing elements (${m.overflowingCount}):`)
      for (const o of m.overflowingElements) findings.push(`  - ${o.desc} [left=${o.left} right=${o.right} w=${o.width}]`)
    }
    const clipped = nonEllipsisClipped(r)
    if (clipped.length > 0) {
      findings.push(`- clipped text (${clipped.length} of ${m?.clippedCount ?? 0}, non-ellipsis):`)
      for (const c of clipped) findings.push(`  - ${c.desc} [scroll=${c.scrollWidth} client=${c.clientWidth}]`)
    }
    if (m && m.untranslatedCount > 0) {
      findings.push(`- untranslated JP text (${m.untranslatedCount}): ${m.untranslated.map((s) => JSON.stringify(s)).join(", ")}`)
    }
    findings.push(`- screenshot: [${r.screenshot}](${r.screenshot})`, "")
  }
}

const linkFindings = linkFiles.filter((l) => l.findings.length > 0)
findings.push("## Link checks", "")
if (linkFindings.length === 0) findings.push("(no broken / auth-gated links)", "")
for (const l of linkFindings) {
  findings.push(`### ${l.file} (checked ${l.checked} of ${l.total})`)
  for (const f of l.findings) findings.push(`- ${f.path} → ${f.status} ${f.finalUrl}`)
  findings.push("")
}
fs.writeFileSync(path.join(SWEEP_DIR, "findings.md"), findings.join("\n"))

// ---- stdout totals -------------------------------------------------------
const total = (fn: (r: Record_) => number) => records.reduce((sum, r) => sum + fn(r), 0)
console.log(`pages:            ${records.length} (${projects.join(", ")})`)
console.log(`flagged pages:    ${flagged.length}`)
console.log(`errors:           ${records.filter((r) => r.error).length}`)
console.log(`page errors:      ${total((r) => r.pageErrors.length)}`)
console.log(`console errors:   ${total((r) => r.consoleErrors.length)}`)
console.log(`http >=400:       ${total((r) => r.httpErrors.length)}`)
console.log(`request failures: ${total((r) => r.requestFailures.length)}`)
console.log(`h-overflow pages: ${records.filter((r) => r.metrics?.horizontalOverflow).length}`)
console.log(`overflow els:     ${total((r) => r.metrics?.overflowingCount ?? 0)}`)
console.log(`clipped (non-ellipsis): ${total((r) => nonEllipsisClipped(r).length)}`)
console.log(`untranslated:     ${total((r) => r.metrics?.untranslatedCount ?? 0)}`)
console.log(`link findings:    ${totalLinkFindings()}`)
console.log(`\nwrote ${path.join(SWEEP_DIR, "summary.md")}`)
console.log(`wrote ${path.join(SWEEP_DIR, "findings.md")}`)

function totalLinkFindings(): number {
  return linkFiles.reduce((sum, l) => sum + l.findings.length, 0)
}
