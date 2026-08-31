import { spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"

const SHARD_TOTAL = 12
const playwrightCli = createRequire(import.meta.url).resolve("@playwright/test/cli")
const forwardedArgs = process.argv.slice(2)
let exitCode = 0

for (let shardId = 1; shardId <= SHARD_TOTAL; shardId += 1) {
  const shardOutputRoot = path.join(os.tmpdir(), "poker-rakeback-playwright", `shard-${shardId}`)
  const result = spawnSync(
    process.execPath,
    [
      playwrightCli,
      "test",
      ...forwardedArgs,
      `--shard=${shardId}/${SHARD_TOTAL}`,
      `--output=${path.join(shardOutputRoot, "test-results")}`,
    ],
    {
      env: {
        ...process.env,
        E2E_SHARD_ID: String(shardId),
        PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(shardOutputRoot, "playwright-report"),
      },
      stdio: "inherit",
    },
  )

  if (result.error) console.error(`E2E shard ${shardId}/${SHARD_TOTAL} could not start`)
  if (result.status !== 0 && exitCode === 0) exitCode = result.status ?? 1
}

process.exitCode = exitCode
