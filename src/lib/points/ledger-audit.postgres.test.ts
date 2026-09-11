import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import pg from 'pg'
import { describe, expect, test } from 'vitest'

const databaseUrl = process.env.LEDGER_AUDIT_TEST_DATABASE_URL
const tsxCli = createRequire(import.meta.url).resolve('tsx/cli')

describe.skipIf(!databaseUrl)('台帳監査CLIの記録時点照合', () => {
  test('正常な期限切れ・後日承認・同一バッチを誤検知せず、実際の乖離と負債を報告する', async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== '127.0.0.1' || url.port !== '5433' || url.username !== 'poker' || !/^\/poker_rakeback_backend_test_ledger_audit_[a-z0-9_]+$/.test(url.pathname)) throw new Error('Fresh dedicated local ledger audit database required')
    const client = new pg.Client({ connectionString: databaseUrl })
    await client.connect()
    const prefix = 'qa-ledger-audit-' + randomUUID()
    const id = (kind: string) => prefix + '-' + kind
    const day = (n: number) => new Date(`2020-01-${String(n).padStart(2, '0')}T00:00:00.000Z`)
    const player = async (kind: string) => {
      await client.query('INSERT INTO players (id,email,"passwordHash","realNameAlpha","screenName","updatedAt") VALUES ($1,$2,\'unused\',\'QA AUDIT\',\'QA audit\',now())', [id(kind), id(kind) + '@example.invalid'])
    }
    const entry = async (kind: string, suffix: string, points: number, balance: number, effective: number, created: number, approved: number | null, expires: number | null = null, status = 'approved') => {
      await client.query('INSERT INTO point_ledger_entries (id,"playerId","entryType","pointsDelta","balanceAfter",status,"effectiveAt","createdAt","approvedAt","expiresAt","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())', [id(kind + '-' + suffix), id(kind), points < 0 ? 'adjust' : 'grant', points, balance, status, day(effective), day(created), approved === null ? null : day(approved), expires === null ? null : day(expires)])
    }
    const run = () => {
      const result = spawnSync(process.execPath, [tsxCli, 'scripts/audit-ledger.ts'], {
        cwd: process.cwd(), encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024,
        env: { ...process.env, DATABASE_URL: databaseUrl!, DB_SSL_NO_VERIFY: '0', PGOPTIONS: '-c default_transaction_read_only=on' },
      })
      if (result.error) throw result.error
      return result
    }
    try {
      const actual = await client.query('SELECT current_database() AS name,current_user AS actor,inet_server_port() AS port')
      expect(actual.rows).toEqual([{ name: url.pathname.slice(1), actor: 'poker', port: 5432 }])
      expect((await client.query('SELECT count(*)::int AS n FROM players')).rows[0].n).toBe(0)
      expect((await client.query('SELECT count(*)::int AS n FROM point_ledger_entries')).rows[0].n).toBe(0)
      for (const kind of ['expired', 'backdated', 'batch']) await player(kind)
      await entry('expired', 'credit', 100, 100, 1, 1, null, 2)
      await entry('backdated', 'first', 100, 100, 2, 2, 2)
      await entry('backdated', 'late', 50, 150, 1, 1, 3)
      // The intermediate snapshot sorts last by ID; there is no per-row approval order.
      await entry('batch', 'a-final', 100, 200, 1, 1, 3)
      await entry('batch', 'z-intermediate', 100, 100, 1, 1, 3)
      await entry('expired', 'pending', 999, 999, 4, 4, null, null, 'pending')
      await entry('expired', 'rejected', 999, 999, 4, 4, 4, null, 'rejected')
      const healthy = run()
      expect(healthy.status, healthy.stdout + healthy.stderr).toBe(0)
      expect(healthy.stdout.trim().split(/\r?\n/)).toHaveLength(1)
      expect(healthy.stderr).toMatch(/R-02 drift != 0\s*:\s*0/)

      for (const kind of ['bad', 'bad-batch', 'debt']) await player(kind)
      await entry('bad', 'credit', 100, 999, 1, 1, 1)
      await entry('bad-batch', 'a', 100, 100, 1, 1, 3)
      await entry('bad-batch', 'z', 100, 199, 1, 1, 3)
      await entry('debt', 'adjust', -50, -50, 1, 1, 1)
      const broken = run()
      expect(broken.status, broken.stderr).toBe(1)
      const [header, ...lines] = broken.stdout.trim().split(/\r?\n/).map(line => line.split(','))
      const rows = lines.map(values => Object.fromEntries(header.map((key, index) => [key, values[index]])))
      expect(rows).toHaveLength(3)
      expect(rows.map(row => row.playerId).sort()).toEqual([id('bad'), id('bad-batch'), id('debt')].sort())
      expect(rows.find(row => row.playerId === id('bad'))).toMatchObject({ recalculatedSigned: '100', recordedBalanceAfter: '999', recalculatedSnapshot: '100', balanceAfterDrift: '899', issues: 'R-02:drift' })
      expect(rows.find(row => row.playerId === id('bad-batch'))).toMatchObject({ recalculatedSnapshot: '200', balanceAfterDrift: '-1', issues: 'R-02:drift' })
      expect(rows.find(row => row.playerId === id('debt'))).toMatchObject({ recalculatedDebt: '50', recalculatedSigned: '-50', balanceAfterDrift: '0', issues: 'R-01:debt' })
      expect(broken.stderr).toMatch(/R-01 debt > 0\s*:\s*1/)
      expect(broken.stderr).toMatch(/R-02 drift != 0\s*:\s*2/)
      expect(broken.stderr).not.toContain('adjust 行での是正が必要')
    } finally {
      // Confirmed ledger history is append-only; keep fixtures in this dedicated DB.
      await client.end()
    }
  }, 90000)
})
