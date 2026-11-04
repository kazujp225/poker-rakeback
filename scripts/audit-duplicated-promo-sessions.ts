/**
 * 同じ稼働が複数の特典レポートに出るもの、および1つの稼働に
 * 別特典向けの付与が複数あるものを一覧する。読み取り専用。
 *
 *   DATABASE_URL='postgresql://...' npx tsx scripts/audit-duplicated-promo-sessions.ts
 *   DATABASE_URL='postgresql://...' npx tsx scripts/audit-duplicated-promo-sessions.ts cmqdqz7yn00012bkbyuvfux8p
 *
 * プレイヤーIDは引数か AUDIT_PLAYER_ID。省略すると全プレイヤー。
 * Supabase の pooler で証明書検証に失敗する場合だけ DB_SSL_NO_VERIFY=1 を付ける。
 * INSERT / UPDATE / DELETE はしない（BEGIN READ ONLY）。
 *
 * promoApplicationId 列がまだ無い本番でも動く。その場合、すべての稼働は特典未指定として扱う。
 * 特典を指定した稼働は、その申込だけをレポート対象にする。未指定の既存稼働は、
 * 期間が重なる特典が2つ以上あるときだけ出す。
 */
import pg from "pg"

import { grantFanoutRows, reportFanoutRows, type FanoutApplication, type GrantFanout } from "../src/lib/sessions/promo-fanout-audit"

function poolConfig(connectionString: string): pg.PoolConfig {
  const noVerify = process.env.DB_SSL_NO_VERIFY === "1"
  if (!noVerify) return { connectionString, max: 1 }
  const url = new URL(connectionString)
  url.searchParams.delete("sslmode")
  return { connectionString: url.toString(), max: 1, ssl: { rejectUnauthorized: false } }
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function writeCsv(header: string[], rows: Array<Array<unknown>>) {
  console.log(header.join(","))
  for (const row of rows) console.log(row.map(csvCell).join(","))
}

type ApplicationRow = {
  player_id: string
  player_name: string
  session_id: string
  session_status: string
  store_name: string
  timezone: string
  started_at: Date
  ended_at: Date | null
  play_minutes: number | null
  selected_application_id: string | null
  room_id: string
  application_id: string
  visit_start: string
  visit_end: string
  promotion_id: string
  promo_title: string
  target_all_rooms: boolean
  target_room_ids: string[] | null
}

type GrantRow = {
  session_id: string
  player_id: string
  player_name: string
  promotion_id: string | null
  promo_title: string | null
  status: string
  points: number
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error("DATABASE_URL is not set")
  const playerId = process.argv[2] || process.env.AUDIT_PLAYER_ID || null
  const pool = new pg.Pool(poolConfig(databaseUrl))
  const client = await pool.connect()
  try {
    await client.query("BEGIN READ ONLY")
    await client.query("SET LOCAL statement_timeout = '60s'")
    const column = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'sessions' AND column_name = 'promoApplicationId'
       ) AS exists`,
    )
    const hasSelection = column.rows[0]?.exists === true
    const selectedSql = hasSelection ? `s."promoApplicationId"` : `NULL::text`
    const applications = await client.query<ApplicationRow>(
      `SELECT
         p.id AS player_id,
         COALESCE(p."realNameAlpha", p."screenName") AS player_name,
         s.id AS session_id,
         s.status AS session_status,
         r.name AS store_name,
         c.timezone,
         s."startedAt" AS started_at,
         s."endedAt" AS ended_at,
         s."totalPlayMinutes" AS play_minutes,
         ${selectedSql} AS selected_application_id,
         s."roomId" AS room_id,
         a.id AS application_id,
         a."visitStartDate" AS visit_start,
         a."visitEndDate" AS visit_end,
         ci.id AS promotion_id,
         ci.title AS promo_title,
         ci."targetAllRooms" AS target_all_rooms,
         ci."targetRoomIds" AS target_room_ids
       FROM sessions s
       JOIN players p ON p.id = s."playerId"
       JOIN poker_rooms r ON r.id = s."roomId"
       JOIN countries c ON c.id = r."countryId"
       JOIN promo_applications a ON a."playerId" = s."playerId"
         AND a."adminStatus" IN ('approved', 'ended')
         AND a."promotionId" IS NOT NULL
       JOIN content_items ci ON ci.id = a."promotionId"
       WHERE s.status IN ('completed', 'force_closed')
         AND ($1::text IS NULL OR p.id = $1)`,
      [playerId],
    )
    const grants = await client.query<GrantRow>(
      `SELECT
         le."relatedSessionId" AS session_id,
         p.id AS player_id,
         COALESCE(p."realNameAlpha", p."screenName") AS player_name,
         camp."promotionId" AS promotion_id,
         ci.title AS promo_title,
         le.status,
         le."pointsDelta" AS points
       FROM point_ledger_entries le
       JOIN sessions s ON s.id = le."relatedSessionId"
       JOIN players p ON p.id = s."playerId"
       LEFT JOIN point_rules pr ON pr.id = le."relatedRuleId"
       LEFT JOIN campaigns camp ON camp.id = pr."campaignId"
       LEFT JOIN content_items ci ON ci.id = camp."promotionId"
       WHERE le."entryType" IN ('grant', 'grant_bonus')
         AND le.status IN ('pending', 'approved', 'applied')
         AND ($1::text IS NULL OR p.id = $1)`,
      [playerId],
    )
    await client.query("ROLLBACK")

    const reportRows = reportFanoutRows(applications.rows.map((row): FanoutApplication => ({
      sessionId: row.session_id,
      playerId: row.player_id,
      playerName: row.player_name,
      sessionStatus: row.session_status,
      storeName: row.store_name,
      timezone: row.timezone,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      playMinutes: row.play_minutes,
      selectedApplicationId: row.selected_application_id,
      roomId: row.room_id,
      applicationId: row.application_id,
      visitStart: row.visit_start,
      visitEnd: row.visit_end,
      promotionId: row.promotion_id,
      promoTitle: row.promo_title,
      targetAllRooms: row.target_all_rooms,
      targetRoomIds: row.target_room_ids ?? [],
    })))
    const grantRows = grantFanoutRows(grants.rows.flatMap((row): GrantFanout[] => (
      row.promotion_id
        ? [{
            sessionId: row.session_id,
            playerId: row.player_id,
            playerName: row.player_name,
            promotionId: row.promotion_id,
            promoTitle: row.promo_title ?? "",
            status: row.status,
            points: row.points,
          }]
        : []
    )))

    console.log("# report_fanout")
    writeCsv(
      ["player_id", "player_name", "session_id", "status", "store", "started_at", "ended_at", "play_minutes", "selected_application_id", "match_count", "promotion_id", "promo_title", "application_id"],
      reportRows.map((row) => [
        row.playerId, row.playerName, row.sessionId, row.sessionStatus, row.storeName,
        row.startedAt, row.endedAt, row.playMinutes, row.selectedApplicationId, row.matchCount,
        row.promotionId, row.promoTitle, row.applicationId,
      ]),
    )
    console.log("# grant_fanout")
    writeCsv(
      ["player_id", "player_name", "session_id", "promotion_count", "promotion_id", "promo_title", "pending_rows", "confirmed_rows", "points"],
      grantRows.map((row) => [
        row.playerId, row.playerName, row.sessionId, row.promotionCount, row.promotionId,
        row.promoTitle, row.pendingRows, row.confirmedRows, row.points,
      ]),
    )
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
