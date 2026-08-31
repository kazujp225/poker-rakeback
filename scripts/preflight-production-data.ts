/**
 * 本番デプロイ前のデータ棚卸し（読み取り専用）。
 *
 * このブランチの新しいマイグレーションは、既存データが新しい制約に
 * 違反していると「黙って壊す」のではなく RAISE EXCEPTION で止まる。
 * render.yaml の preDeployCommand で migrate deploy が走るため、
 * 違反が残っているとデプロイがその場で失敗する。
 *
 * 本スクリプトは SELECT しか実行しない。マージ前に本番レプリカへ向けて
 * 実行し、blocker が 0 件であることを確認する。
 *
 *   DATABASE_URL=postgresql://... npx tsx scripts/preflight-production-data.ts
 */
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");

/**
 * マネージドPostgres（Supabase pooler 等）は中間CAが既定のトラストストアに
 * 無く、証明書検証で接続できないことがある。運用時の読み取り専用スクリプトに
 * 限り DB_SSL_NO_VERIFY=1 で検証を外せるようにする（通信自体は暗号化される）。
 * アプリ本体では I-06 / W-07 のとおり検証なしの接続を禁止している。
 */
function poolConfig(connectionString: string): pg.PoolConfig {
  const noVerify = process.env.DB_SSL_NO_VERIFY === "1";
  if (!noVerify) return { connectionString, max: 2 };

  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    max: 2,
    ssl: { rejectUnauthorized: false },
  };
}

type Severity = "blocker" | "warning";

/**
 * dateOfBirth は移行前が text、移行後が date。
 * どちらのスキーマでも動くよう、実際の列型を見て SQL を切り替える。
 */
async function dateOfBirthIsText(pool: pg.Pool): Promise<boolean> {
  const { rows } = await pool.query<{ data_type: string }>(
    `SELECT data_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'players'
       AND column_name = 'dateOfBirth'`,
  );
  return rows[0]?.data_type === "text" || rows[0]?.data_type === "character varying";
}

type Check = {
  id: string;
  severity: Severity;
  title: string;
  /** 件数を返す SQL。1行1列（count）を返すこと。 */
  countSql: string;
  /** 該当行の例を出す SQL（任意）。 */
  sampleSql?: string;
  remedy: string;
};

function buildChecks(dobIsText: boolean): Check[] {
  const dobValid = dobIsText
    ? `"dateOfBirth" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`
    : "true";
  const dobAsDate = dobIsText ? `"dateOfBirth"::date` : `"dateOfBirth"`;

  return [
    {
      id: "R-01",
      severity: "blocker",
      title: "ポイント台帳の負残高（プレイヤー単位の net < 0）",
      countSql: `SELECT count(*) FROM (
        SELECT "playerId" FROM point_ledger_entries
        WHERE status IN ('approved','applied')
        GROUP BY 1 HAVING SUM("pointsDelta") < 0) d`,
      sampleSql: `SELECT "playerId", SUM("pointsDelta") AS net FROM point_ledger_entries
        WHERE status IN ('approved','applied')
        GROUP BY 1 HAVING SUM("pointsDelta") < 0 ORDER BY net LIMIT 5`,
      remedy: "adjust 是正行を追記して0以上へ。詳細は scripts/audit-ledger.ts",
    },
    {
      id: "R-03/R-04",
      severity: "warning",
      title: "relatedSessionId 欠落の grant_bonus（物理削除・孤児 pending の痕跡）",
      countSql: `SELECT count(*) FROM point_ledger_entries
        WHERE "entryType" = 'grant_bonus' AND "relatedSessionId" IS NULL`,
      sampleSql: `SELECT id, note FROM point_ledger_entries
        WHERE "entryType" = 'grant_bonus' AND "relatedSessionId" IS NULL
          AND note LIKE '%[session:%' LIMIT 5`,
      remedy: "note の [session:...] から relatedSessionId を backfill。逆引き不能な行は監査リストへ",
    },
    {
      id: "R-05",
      severity: "warning",
      title: "テスト由来と疑われる 50,000pt 付与",
      countSql: `SELECT count(*) FROM point_ledger_entries
        WHERE "pointsDelta" = 50000
          AND ("idempotencyKey" IS NULL OR note ILIKE '%test%')`,
      sampleSql: `SELECT id, "playerId", "pointsDelta", note, "createdAt"
        FROM point_ledger_entries
        WHERE "pointsDelta" = 50000
          AND ("idempotencyKey" IS NULL OR note ILIKE '%test%')
        ORDER BY "createdAt" LIMIT 5`,
      remedy: "本番プレイヤーに残っていれば adjust 行で打ち消す",
    },
    {
      id: "R-06",
      severity: "blocker",
      title: "マイグレーションの二重記録",
      countSql: `SELECT count(*) FROM (
        SELECT migration_name FROM _prisma_migrations
        GROUP BY 1 HAVING count(*) > 1) d`,
      sampleSql: `SELECT migration_name, count(*) AS rows,
          count(*) FILTER (WHERE finished_at IS NOT NULL) AS finished,
          count(*) FILTER (WHERE rolled_back_at IS NOT NULL) AS rolled_back
        FROM _prisma_migrations GROUP BY 1 HAVING count(*) > 1 LIMIT 5`,
      remedy: "検証用クローンでリハーサル後、prisma migrate resolve で状態を揃える",
    },
    {
      id: "R-07",
      severity: "warning",
      title: "コード側に存在しない site_settings テーブル（スキーマドリフト）",
      countSql: `SELECT count(*) FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'site_settings'`,
      remedy: "schema.prisma へ取り込むか DROP するかを決め、マイグレーションに落とす",
    },
    {
      id: "R-08",
      severity: "warning",
      title: "デモ管理者IDで承認された台帳行",
      countSql: `SELECT count(*) FROM point_ledger_entries
        WHERE "approvedByActorId" IN ('admin-ichiro', 'staff-metro')`,
      sampleSql: `SELECT id, "playerId", "pointsDelta", "approvedByActorId", "approvedAt"
        FROM point_ledger_entries
        WHERE "approvedByActorId" IN ('admin-ichiro', 'staff-metro')
        ORDER BY "approvedAt" DESC LIMIT 5`,
      remedy: "身に覚えのないアカウントを無効化し、不正ポイントは adjust で相殺",
    },
    {
      id: "R-09",
      severity: "warning",
      title: "バックデートされたセッション（開始が作成より5分以上前）",
      countSql: `SELECT count(*) FROM sessions
        WHERE "startedAt" < "createdAt" - interval '5 minutes'`,
      sampleSql: `SELECT id, "playerId", "startedAt", "createdAt",
        (EXTRACT(EPOCH FROM ("createdAt" - "startedAt")) / 60)::int AS backdate_min
        FROM sessions WHERE "startedAt" < "createdAt" - interval '5 minutes'
        ORDER BY backdate_min DESC LIMIT 5`,
      remedy: "由来ポイントを rejected + adjust で打ち消す（物理削除しない）",
    },
    {
      id: "R-10",
      severity: "warning",
      title: "プロモ未紐づけ（promotionId IS NULL）の申込",
      countSql: `SELECT count(*) FROM promo_applications WHERE "promotionId" IS NULL`,
      remedy: "本来のプロモへ再紐付けするか adminStatus をアーカイブ側へ寄せる",
    },
    {
      id: "R-11",
      severity: "warning",
      title: "同一セッションに複数のルール由来 grant（重複付与）",
      countSql: `SELECT count(*) FROM (
        SELECT "relatedSessionId" FROM point_ledger_entries
        WHERE "entryType" = 'grant' AND "relatedRuleId" IS NOT NULL
          AND "relatedSessionId" IS NOT NULL
        GROUP BY 1 HAVING count(*) > 1) d`,
      remedy: "重複分を rejected 化し adjust で打ち消す",
    },
    {
      id: "R-12",
      severity: "warning",
      title: "必要時間に達しているのに active で固まったミッション",
      countSql: `SELECT count(*) FROM unapproved_point_allocations
        WHERE status = 'active' AND "completedHours" >= "requiredHours" - 1e-6`,
      sampleSql: `SELECT id, "playerId", "requiredHours", "completedHours", "remainingPoints"
        FROM unapproved_point_allocations
        WHERE status = 'active' AND "completedHours" >= "requiredHours" - 1e-6 LIMIT 5`,
      remedy: "completed にし、未付与分を pending の付与経路で投入",
    },
    {
      id: "R-13",
      severity: "warning",
      title: "達成報酬 grant_bonus の二重付与",
      countSql: `SELECT count(*) FROM (
        SELECT "playerId", "relatedRuleId", note FROM point_ledger_entries
        WHERE "entryType" = 'grant_bonus'
        GROUP BY 1, 2, 3 HAVING count(*) > 1) d`,
      remedy: "片方を rejected + adjust。idempotencyKey を backfill してから UNIQUE を有効化",
    },
    {
      id: "R-14",
      severity: "warning",
      title: "TZ境界セッション（Asia/Manila の UTC 8時前開始）",
      countSql: `SELECT count(*) FROM sessions s
        JOIN poker_rooms r ON r.id = s."roomId"
        JOIN countries c ON c.id = r."countryId"
        WHERE c.timezone = 'Asia/Manila'
          AND EXTRACT(HOUR FROM s."startedAt") < 8`,
      remedy: "TZ統一後に再計算し、差分のみ adjust 行で補正",
    },
    {
      id: "R-15",
      severity: "blocker",
      title: "訪問期間の不正フォーマット（型移行前クレンジング）",
      countSql: `SELECT count(*) FROM promo_applications
        WHERE "visitStartDate" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
           OR "visitEndDate" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`,
      sampleSql: `SELECT id, "visitStartDate", "visitEndDate" FROM promo_applications
        WHERE "visitStartDate" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
           OR "visitEndDate" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' LIMIT 5`,
      remedy: "補正しないと CHECK 制約の追加に失敗する",
    },
    {
      id: "R-16",
      severity: "blocker",
      title: "キャンペーン期間の逆転",
      countSql: `SELECT count(*) FROM campaigns WHERE "startDate" > "endDate"`,
      sampleSql: `SELECT id, "startDate", "endDate" FROM campaigns
        WHERE "startDate" > "endDate" LIMIT 5`,
      remedy: "補正後に campaigns_date_order が張れる",
    },
    {
      id: "R-17",
      severity: "warning",
      title: "セッション時間の不整合（終了<開始・経過超過）",
      countSql: `SELECT count(*) FROM sessions
        WHERE "endedAt" IS NOT NULL
          AND ("endedAt" <= "startedAt"
            OR "totalPlayMinutes" + COALESCE("totalBreakMinutes", 0)
               > EXTRACT(EPOCH FROM ("endedAt" - "startedAt")) / 60 + 1)`,
      remedy: "由来ポイントを rejected + adjust で打ち消す",
    },
    {
      id: "R-18",
      severity: "warning",
      title: "非整数 points を持つキャンペーンルール",
      countSql: `SELECT count(*) FROM point_rules
        WHERE params::text ~ '"(points|pointsPerUnit|bonusPoints)"\\s*:\\s*[0-9]+\\.[0-9]+'`,
      sampleSql: `SELECT id FROM point_rules
        WHERE params::text ~ '"(points|pointsPerUnit|bonusPoints)"\\s*:\\s*[0-9]+\\.[0-9]+' LIMIT 5`,
      remedy: "丸めた値に params を更新",
    },
    {
      id: "R-19",
      severity: "warning",
      title: "承認後に更新された申込／却下済みなのに active なミッション",
      countSql: `SELECT (
          (SELECT count(*) FROM promo_applications
            WHERE "adminStatus" = 'approved' AND "adminReviewedAt" IS NOT NULL
              AND "updatedAt" > "adminReviewedAt" + interval '1 minute')
        + (SELECT count(*) FROM promo_applications a
            JOIN unapproved_point_allocations u
              ON u."promotionId" = a."promotionId" AND u."playerId" = a."playerId"
            WHERE a."adminStatus" = 'rejected' AND u.status = 'active')) AS count`,
      remedy: "前者は差分を adjust、後者は allocation を cancelled へ",
    },
    {
      id: "R-20",
      severity: "warning",
      title: "却下済みなのに registrationStage='tier2_approved'",
      countSql: `SELECT count(*) FROM promo_applications pa
        JOIN players p ON p.id = pa."playerId"
        WHERE pa."adminStatus" = 'rejected' AND p."registrationStage" = 'tier2_approved'`,
      remedy: "運用判断のうえ registrationStage を戻す（台帳には触れない）",
    },
    {
      id: "R-21",
      severity: "warning",
      title: "期限切れ後の取消で pointsDelta>0 のまま残る返金行",
      countSql: `SELECT count(*) FROM point_ledger_entries
        WHERE "entryType" = 'purchase_refund' AND "pointsDelta" > 0
          AND "expiresAt" IS NOT NULL AND "expiresAt" <= "createdAt"`,
      remedy: "既存行は変更せず監査記録で訂正（負のadjustは追加しない）",
    },
    {
      id: "R-22",
      severity: "warning",
      title: "交換却下で+1年延長された返却行",
      countSql: `SELECT count(*) FROM point_ledger_entries
        WHERE "relatedExchangeId" IS NOT NULL AND "pointsDelta" > 0
          AND "expiresAt" > "createdAt" + interval '364 days'`,
      remedy: "不当に復活した額を負のadjustで打ち消す（既存行の期限は書き換えない）",
    },
    {
      id: "R-23",
      severity: "warning",
      title: "Storage 側の孤児画像（別スクリプトで突合）",
      countSql: `SELECT 0 AS count`,
      remedy: "scripts/cleanup-orphan-kyc-objects.ts を --dry-run で実行して突合する",
    },
    {
      id: "R-24",
      severity: "blocker",
      title: "同一国で期間が重なる／逆転した為替レート",
      countSql: `SELECT (
          (SELECT count(*) FROM exchange_rates a
            JOIN exchange_rates b ON a."countryId" = b."countryId" AND a.id < b.id
            AND tsrange(a."effectiveFrom", COALESCE(a."effectiveTo", 'infinity'::timestamp))
             && tsrange(b."effectiveFrom", COALESCE(b."effectiveTo", 'infinity'::timestamp)))
        + (SELECT count(*) FROM exchange_rates
            WHERE "effectiveTo" IS NOT NULL AND "effectiveTo" < "effectiveFrom")) AS count`,
      sampleSql: `SELECT a.id AS a_id, b.id AS b_id, a."countryId",
          a."effectiveFrom" AS a_from, a."effectiveTo" AS a_to,
          b."effectiveFrom" AS b_from, b."effectiveTo" AS b_to
        FROM exchange_rates a
        JOIN exchange_rates b ON a."countryId" = b."countryId" AND a.id < b.id
        AND tsrange(a."effectiveFrom", COALESCE(a."effectiveTo", 'infinity'::timestamp))
         && tsrange(b."effectiveFrom", COALESCE(b."effectiveTo", 'infinity'::timestamp))
        LIMIT 10`,
      remedy: "effectiveTo を埋めて解消しないと EXCLUDE 制約の追加に失敗する",
    },
    {
      id: "R-25/cards",
      severity: "blocker",
      title: "同一店舗で重複したカード番号",
      countSql: `SELECT count(*) FROM (
        SELECT "roomId", "cardNumber" FROM player_cards
        GROUP BY 1, 2 HAVING count(*) > 1) d`,
      sampleSql: `SELECT "roomId", "cardNumber", count(*) AS rows FROM player_cards
        GROUP BY 1, 2 HAVING count(*) > 1 LIMIT 5`,
      remedy: "重複を統合してから一意索引を張る",
    },
    {
      id: "R-25/kyc",
      severity: "blocker",
      title: "同一プレイヤーに複数の pending KYC",
      countSql: `SELECT count(*) FROM (
        SELECT "playerId" FROM kyc_verifications WHERE status = 'pending'
        GROUP BY 1 HAVING count(*) > 1) d`,
      remedy: "最古1件を残し、残りを rejected にする",
    },
    {
      id: "R-25/promo",
      severity: "blocker",
      title: "同一プロモへの重複申込（pending/approved）",
      // Postgres の一意索引は NULL 同士を衝突扱いしないため、
      // promotionId IS NULL の重複は索引作成を妨げない（R-10 で別途扱う）。
      countSql: `SELECT count(*) FROM (
        SELECT "playerId", "promotionId" FROM promo_applications
        WHERE "adminStatus" IN ('pending', 'approved') AND "promotionId" IS NOT NULL
        GROUP BY 1, 2 HAVING count(*) > 1) d`,
      sampleSql: `SELECT "playerId", "promotionId", count(*) AS rows,
          min("createdAt") AS oldest, max("createdAt") AS newest
        FROM promo_applications
        WHERE "adminStatus" IN ('pending','approved') AND "promotionId" IS NOT NULL
        GROUP BY 1, 2 HAVING count(*) > 1 LIMIT 10`,
      remedy: "最古1件を残し、残りを rejected にする",
    },
    {
      id: "R-25/rates",
      severity: "blocker",
      title: "同一店舗でアクティブなレート名の重複",
      countSql: `SELECT count(*) FROM (
        SELECT "roomId", label FROM rate_options WHERE status = 'active'
        GROUP BY 1, 2 HAVING count(*) > 1) d`,
      remedy: "統合するか片方を archived にする",
    },
    {
      id: "R-26",
      severity: "blocker",
      title: "正規化すると衝突するメールアドレス",
      countSql: `SELECT (
          (SELECT count(*) FROM (SELECT lower(btrim(email)) e FROM players
            GROUP BY 1 HAVING count(*) > 1) d1)
        + (SELECT count(*) FROM (SELECT lower(btrim(email)) e FROM admins
            GROUP BY 1 HAVING count(*) > 1) d2)
        + (SELECT count(*) FROM (SELECT lower(btrim(email)) e FROM shop_staffs
            GROUP BY 1 HAVING count(*) > 1) d3)) AS count`,
      remedy: "衝突を統合しないと正規化マイグレーションが中止される",
    },
    {
      id: "R-27",
      severity: "warning",
      title: "前後に空白があるレート名",
      countSql: `SELECT count(*) FROM rate_options WHERE label <> btrim(label)`,
      remedy: "衝突を先に統合してから btrim する",
    },
    {
      id: "R-28",
      severity: "blocker",
      title: "対象店舗なし（targetAllRooms=false かつ targetRoomIds 空）",
      countSql: `SELECT count(*) FROM content_items
        WHERE "targetAllRooms" = false
          AND cardinality(COALESCE("targetRoomIds", ARRAY[]::text[])) = 0`,
      sampleSql: `SELECT id, title FROM content_items
        WHERE "targetAllRooms" = false
          AND cardinality(COALESCE("targetRoomIds", ARRAY[]::text[])) = 0 LIMIT 5`,
      remedy: "全店舗対象か明示指定かを人が判断する（移行は自動で寄せない）",
    },
    ...(dobIsText
      ? [
          {
            id: "R-29/format",
            severity: "warning" as Severity,
            title: "date へ変換できない dateOfBirth（移行で NULL になる）",
            countSql: `SELECT count(*) FROM players
              WHERE "dateOfBirth" IS NOT NULL AND NOT (${dobValid})`,
            sampleSql: `SELECT id, "dateOfBirth" FROM players
              WHERE "dateOfBirth" IS NOT NULL AND NOT (${dobValid}) LIMIT 5`,
            remedy: "意図した値なら移行前に補正する（放置すると NULL 化される）",
          },
        ]
      : []),
    {
      id: "R-29/minor",
      severity: "blocker",
      title: "18歳未満の生年月日",
      countSql: `SELECT count(*) FROM players
        WHERE "dateOfBirth" IS NOT NULL AND ${dobValid}
          AND ${dobAsDate} > CURRENT_DATE - INTERVAL '18 years'`,
      sampleSql: `SELECT id, "dateOfBirth" FROM players
        WHERE "dateOfBirth" IS NOT NULL AND ${dobValid}
          AND ${dobAsDate} > CURRENT_DATE - INTERVAL '18 years' LIMIT 5`,
      remedy: "業務判断のうえ補正または退会処理（CHECK が張れない）",
    },
    {
      id: "R-30",
      severity: "blocker",
      title: "孤児参照（countryId / promotionId）",
      countSql: `SELECT (
          (SELECT count(*) FROM promo_applications
            WHERE "countryId" NOT IN (SELECT id FROM countries))
        + (SELECT count(*) FROM player_availabilities
            WHERE "countryId" NOT IN (SELECT id FROM countries))
        + (SELECT count(*) FROM unapproved_point_allocations u
            LEFT JOIN content_items c ON c.id = u."promotionId"
            WHERE c.id IS NULL)) AS count`,
      sampleSql: `SELECT 'promo_applications.countryId' AS kind, "countryId" AS value,
          count(*) AS rows FROM promo_applications
        WHERE "countryId" NOT IN (SELECT id FROM countries) GROUP BY 1, 2
        UNION ALL
        SELECT 'player_availabilities.countryId', "countryId", count(*)
        FROM player_availabilities
        WHERE "countryId" NOT IN (SELECT id FROM countries) GROUP BY 1, 2
        UNION ALL
        SELECT 'allocation.promotionId', COALESCE(u."promotionId", '(null)'), count(*)
        FROM unapproved_point_allocations u
        LEFT JOIN content_items c ON c.id = u."promotionId"
        WHERE c.id IS NULL GROUP BY 1, 2`,
      remedy: "countryId を張り替え、孤児 allocation は cancelled にしてから FK を張る",
    },
    {
      id: "R-31",
      severity: "warning",
      title: "未知の timeSlots 値",
      countSql: `SELECT count(*) FROM (
        SELECT DISTINCT unnest("timeSlots") AS slot FROM player_availabilities) d
        WHERE slot NOT IN ('morning', 'afternoon', 'evening', 'night')`,
      sampleSql: `SELECT DISTINCT unnest("timeSlots") AS slot FROM player_availabilities LIMIT 10`,
      remedy: "既知スロットへ寄せるか配列から除去する",
    },
    {
      id: "R-32",
      severity: "blocker",
      title: "CHECK制約の許可集合にないstatus / kind / entryType",
      countSql: `SELECT (
          (SELECT count(*) FROM point_ledger_entries
            WHERE status NOT IN ('pending', 'approved', 'rejected', 'applied')
               OR "entryType" NOT IN (
                 'grant', 'grant_bonus', 'expire', 'purchase', 'purchase_refund', 'adjust',
                 'exchange_reserve', 'exchange_cancel', 'exchange_confirm', 'point2_activate'))
        + (SELECT count(*) FROM sessions
            WHERE status NOT IN ('active', 'on_break', 'completed', 'force_closed'))
        + (SELECT count(*) FROM promo_applications
            WHERE "adminStatus" NOT IN ('pending', 'approved', 'rejected'))
        + (SELECT count(*) FROM shop_approvals
            WHERE "shopStatus" NOT IN ('pending', 'approved', 'rejected'))
        + (SELECT count(*) FROM kyc_verifications
            WHERE status NOT IN ('pending', 'approved', 'rejected'))
        + (SELECT count(*) FROM content_items
            WHERE status NOT IN ('draft', 'active', 'archived')
               OR kind NOT IN ('promo', 'ad', 'news', 'feature'))) AS count`,
      remedy: "許可済みの状態へ補正してからCHECK制約をVALIDATEする",
    },
  ];
}

async function main() {
  const pool = new pg.Pool(poolConfig(databaseUrl));
  const failures: Array<{ check: Check; count: number }> = [];
  const executionErrors: Array<{ check: Check; error: Error }> = [];

  try {
    const checks = buildChecks(await dateOfBirthIsText(pool));
    for (const check of checks) {
      let count: number;
      try {
        const { rows } = await pool.query<{ count: string }>(check.countSql);
        count = Number(rows[0]?.count ?? 0);
      } catch (error) {
        const executionError =
          error instanceof Error ? error : new Error(String(error));
        executionErrors.push({ check, error: executionError });
        console.log(
          `?  ${check.id.padEnd(22)} ${check.title} — 実行できず: ${executionError.message}`,
        );
        continue;
      }

      const mark = count === 0 ? "OK" : check.severity === "blocker" ? "NG" : "!!";
      console.log(`${mark} ${check.id.padEnd(22)} ${check.title}: ${count}`);

      if (count > 0) {
        failures.push({ check, count });
        if (check.sampleSql) {
          const { rows } = await pool.query(check.sampleSql);
          for (const row of rows) console.log(`     ${JSON.stringify(row)}`);
        }
        console.log(`     → ${check.remedy}`);
      }
    }
  } finally {
    await pool.end();
  }

  const blockers = failures.filter(({ check }) => check.severity === "blocker");
  console.log("");
  console.log(
    `blocker: ${blockers.length} / warning: ${failures.length - blockers.length} / execution error: ${executionErrors.length}`,
  );
  if (executionErrors.length > 0) {
    console.log("実行できなかった検査があるため、preflight は未完了。");
    process.exitCode = 1;
  } else if (blockers.length > 0) {
    console.log("blocker が残っている状態でデプロイすると、preDeployCommand の");
    console.log("migrate deploy が失敗してデプロイが止まる。先に解消すること。");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
