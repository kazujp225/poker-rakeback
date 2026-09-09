import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
let failed = false
for (const project of ['desktop-chromium', 'mobile-chromium', 'mobile-webkit']) {
  const output = path.join(os.tmpdir(), 'poker-release-e2e', project)
  const result = spawnSync(process.execPath, [cli, 'test', '--config=playwright.release.config.ts', `--project=${project}`, '--reporter=list,html', `--output=${path.join(output, 'results')}`], {
    env: { ...process.env, PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(output, 'report') },
    stdio: 'inherit',
  })
  if (result.error) console.error(result.error)
  if (result.status !== 0) failed = true
}
process.exitCode = failed ? 1 : 0
