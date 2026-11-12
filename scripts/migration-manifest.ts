import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const expectedMigrationChecksums = {
  "20260717000000_baseline":
    "67c7fce5233ded20e585997349a0357c71e234218b9ac20ae000bad532cf7277",
  "20260718000000_store_point_payments":
    "2f4e3566e870e9b113210a99b932579dbb3f35439fce2a51fd942cb6ded36b2f",
  "20260718010000_point_payment_hardening":
    "6ec3b52fc52f5c2fd92e49e1ae6a5fbd3810b97ecdc952660770d1a03d338398",
  "20260718020000_payment_security_and_refunds":
    "a042bc51c3acd799ac0f6267d7ca92a7496040c55bd3a9427ed848b5cf062ef8",
  "20260718030000_reusable_payment_codes":
    "ef7bbbd2cfeb5145dbb62f105ab0cd00093a92a06b095d27dccd5a86ee678cc0",
  "20260718040000_reconcile_active_codes_and_expiry":
    "61c91ac4a3fd7cc7d48cb09c045d0971e1ee4765e76b3c6aa4a1228a0c9407ca",
  "20260718050000_backfill_legacy_point_expiry":
    "4aaa08ac2fd6ffe9a6068ca864cced8af5904351d42934a13057ade4bc82e1df",
  "20260718060000_lock_down_payment_tables":
    "1420242e86e04822eb1496ea80eb7b6c3e6281982b95e4f1531ff6f861a61ae7",
  "20260718070000_lock_down_all_public_tables":
    "73d244c006b1130115991e3f16bca0cedf999abac073c302ccb8205b83a9d140",
  "20260718080000_snapshot_purchase_point_expiry":
    "700ae6a3122211c32629c4876fd9b815e50a1bed9b0ebb68bfde3a8ef1289c28",
  "20260718090000_enforce_active_session_uniqueness":
    "2fc3583bff749618a025886df9c2a43c5526ea8d9276039283bf87737de79e71",
  "20260721000000_content_target_rooms":
    "e7b0103dae7548e6605e8c4d88ad491bc296edfcde901e0086c3dc05b176b4ce",
  "20260721001000_backfill_content_target_rooms":
    "f1b3f2a86843943f8b6ba2eb41edd45656e1769a8b421317eb73aae24abc1ce7",
  "20260721002000_point_rule_target_rates":
    "5c6bf80c251f077afb555d081914f737d34062dcee724cc913bb6894a3ca8a75",
  "20260806062000_favorite_promotions":
    "63c0ffd178afdc7eeec7e220534370661d7b82c051fc7e519236a44c34513e67",
  "20260806070000_disable_external_content_links":
    "4342aba933a28baf549227f17cfc9c554ffa2dfe9a2e0a380aff30ed5b8b311d",
  "20260806080000_promotion_point_campaigns":
    "ae27cf314692bd4ae7f979a477fdb2d1d8253ab7bcbbc0f8a9655194172649ba",
  "20260818000000_assign_rate_to_table":
    "c337994de7e889b78e73c7481814a4cb32ab377fa416aa2a9830fd119ecfbf24",
  "20260818183000_backfill_table_rate":
    "c3153aad207fb0be28ca8e162b3b37233abd2461935792f1546b0b3243b408fc",
  "20260818190000_email_auth_attempts":
    "201488b32531adb61caf0870175bc1a81afab0ee4fa7d395fde66b56d0ec6996",
  "20260820120000_add_table_rates":
    "b6e9c0cf4b99e996872e8ccd45bf1007e61393e515ff0cb6ee25a5765e1c55e6",
  "20260824120000_site_settings":
    "25dc3b1eaf87da8f0d4bdb1ed5764397dac7441c1772f7061370d38e4f1782e2",
  "20260825000000_content_sections":
    "d5ff5e7f5875a6bee316d24513dddd432a3da30cde0291f54b31d8aa23840248",
  "20260825010000_content_line_url":
    "2648e0f94e9999eb36fccc64e93f43b86c705e14e2e2420e0bf2a52595ccf945",
  "20260827000000_news_and_tournaments":
    "0bfaec82f5fea4afb10f091158d2741fb18d30fc11b00b36b9c14ef1d5e66480",
  "20260828000000_upload_rate_limits":
    "5584fb58c64029cea818448e4013c09cc628d69085bd569cef3ce9b0350011eb",
  "20260828010000_upload_rate_limit_bootstrap_invariants":
    "c02912a983ae1442a8089703555ca73d695b8014a7bbe37a89958a43663d82b2",
  "20260828020000_reconcile_schema_history":
    "20c61d3f859b9cb99deb6da98df8d3a7215c4023f21d91e2212df7b264229a02",
  "20260828030000_lock_down_recovered_table_rates":
    "33aa8cb9f284aabc88ba2ef19f0452adcf1004a5ebbc64abbcceaefd28dc16e3",
  "20260828040000_lock_down_favorite_promotions":
    "5ce4aed549ae98a802b1fa53271ea5c63c9ac03f8496e6e3713811e867abf7cc",
  "20260828050000_login_attempts":
    "27d5fba47fff53e7fdab8e09e4ce7fc96fdbb1bd635b837a17fe54b3f9e71ca2",
  "20260828060000_session_minutes_non_negative":
    "c9ca9433c06e8ce3d036fc37cecf4887921282696af2441389438dc2d02c7edb",
  "20260828070000_hot_path_indexes":
    "8699ed14308c7de7a7cef7260698a5fdcc3695d59ecaac3884c28425e63ff285",
  "20260828080000_exchange_points_expire_at":
    "1968f0e8e34187c5e603cda375dd0869cae2d5cfe9da96ee485ea2f0e63ee500",
  "20260828090000_normalize_account_emails":
    "e6d8bead69d443a60a49a414729b57bb00212ac60806ace66e8a2facf86babf9",
  "20260828100000_hot_path_indexes_round2":
    "f3985d849b75365f3561a75df306b244e51c80eb3d2effa302ff028a81085209",
  "20260828110000_missing_unique_constraints":
    "fb1c3bed8eecd54df688640b26bf5fa1c2d31e9720c4ed81e14f5f93e1b92efe",
  "20260828114000_verify_rate_option_unique":
    "73761d5d18486292defb777e68862adbb431d715f488dfcf678636c04e9aa568",
  "20260828115000_drop_legacy_rate_option_unique":
    "d8e88c0427a9506821f73527bccd750c91bb39672dbe0cf3a7de080de862bf9b",
  "20260828120000_append_only_ledger_guard":
    "bf04a98edc17d1bf4469584e81a57f5f7fa3c11494721f95c687a9d61c071128",
  "20260828130000_enable_missing_rls":
    "fe0b8e20c9a01a458c91d58ee9cbe49336113f1c971ae488eaa2dbdc43d961a8",
  "20260828140000_status_check_constraints":
    "823a39165bd19508eb7db3741b49bf6471626ceba5b846e08e4ca9949eeff7f6",
  "20260828150000_content_scope_invariant":
    "ae3e382308b5e62e6dad6abeffeb7191c2744b7ed34e3a099f8c29f86400e8dd",
  "20260828160000_player_onboarding_answers":
    "e4766b3347c5d8ff0efa6700cfbdbaa1d02ce5b57f8f801f6bfc906a1150697e",
  "20260828170000_player_dob_date":
    "f0c50bb167feac73470ccbc678291314e2b7c4c57f0cb822233dccc656238ec2",
  "20260828180000_exchange_rate_decimal":
    "192a188536bf3f39631bb726a144afdf6b6bc62c49a5218124666d28f3876b45",
  "20260828185000_exchange_rate_no_overlap":
    "9bf80b06abd2c4b2bf06d3a896985be1d2bf2bbab9819804e4678878319511ae",
  "20260828189000_restore_orphan_promotions":
    "8208ba42f136f61c085ea47a23057c93e3fafc49a2365ba47451e7c4ab6bcab9",
  "20260828190000_missing_foreign_keys":
    "7496aa6241a857e4016f492016a29fcf131619fddee30ff46948af8af1ac45a1",
  "20260828200000_kyc_image_retention":
    "e40453fcc3fd0a39f041b1ae9c027e1efd2872ebcae5e0436418bd0e01fae018",
  "20260828210000_payment_void_audit":
    "06b740e770e0360221ead2a27b40aa1c6bbdad19b49410aac51cd6edcbafaa77",
  "20260828220000_campaign_date_order":
    "fc71eda97872c7d1326f3f0f83d5cb9d169b7030bbed3709e58df0034d7d6ec8",
  "20260828230000_reconcile_news_updated_at_defaults":
    "6a193c588d0ff75b5142d1aff1cb111043ec2f3b1c120aa77e314b1e3db3173b",
  "20260829000000_expand_content_item_kinds":
    "e45c7ac2e1223cf11621a97b9faeb88e2fdb44b233e820d407bc9e8344cc8586",
  "20260829010000_seed_news_navigation":
    "dbde42782b2517149f46fab5a021fdf79d2bb25d3b1621f9e883c85488cf99cb",
  "20260912000000_perf_indexes":
    "da90296919c7a32c6b00ac2073edfe5c819e5be84e207773747a792e8e28868f",
  "20260913000000_login_attempt_pending_compat":
    "1518fae39cf722ad1e129c0f9d822e294d1a7d24eb4cbd6c89a9fba70e571266",
  "20260918112150_managed_players":
    "15d364cde16850e46cd87ba35af5d4ee8d42264e91c258f8f63d113ad3413375",
  "20260928090000_session_buyins":
    "31ad938600f14b87fccd509b155489787b04ad5d7a5c9a303055be7ff700835d",
  "20260930120000_store_product_quote_pricing":
    "a7131cddbb7082a182307a7578e61d1b6603dea0cb24467781640a622b7bd4c3",
  "20261001090000_drop_store_product_price_type":
    "620ec064e48b8a8e8ec7c8b0f7e98ed8fe1fb535ea1d3e6eafe32a5f074a5030",
  "20261004090000_store_product_image":
    "4365053c962c3fce6dcdeba36cf9f5eed556617ab65f6e5f0fd5788e325438e4",
  "20261009090000_terms_consents":
    "b623820823dcc5d7b8640b6bea8fc5235117f792e53d1a628d1474fcfb8c2478",
  "20261019090000_promo_visit_extensions":
    "596ee98174a99f9f255f9b7eb19990b44ae0dd38b0b9a660704a18451eeee534",
  "20261019110000_promo_document_requirements":
    "c05c05ddbb308804d206843adbbb032aad2dbbdfb987cde8cfed87f780149652",
  "20261020090000_promo_application_ended_status":
    "514388e4a4096dbe7ddba10ee572ec0c683932ab455014bbb2f8b367a326354c",
  "20261022090000_player_admin_notes":
    "4158cbb30816fd731d13a374d2cfcedd08d0f4827a99429685035e07297867f3",
  "20261102090000_promo_application_period_changes":
    "fce07974b42c25460a2ede4bef3671e5f2f1e509fff8f404d11ece3a4fd544d7",
  "20261104120000_session_selected_promo_and_void":
    "ab24a02b5684e70ae8003ff7c2f58612a4caf83bf3c9d2fbfd2b4b7c70868d1f",
  "20261104150000_session_promo_exclusion":
    "0b10c61b308c95d54652fb8bf06032ea4473cb464a99d718d356e85effb7eba7",
  "20261112090000_community_link":
    "88ddd600f6eec246fc56b872d15c5941841f559e2bb03de041fce5978bc036bc",
} as const;

export type VerifiedMigration = {
  name: keyof typeof expectedMigrationChecksums;
  checksum: string;
};

export function loadVerifiedMigrationHistory(
  migrationsPath: string,
): VerifiedMigration[] {
  const expectedNames = Object.keys(expectedMigrationChecksums).sort() as Array<
    keyof typeof expectedMigrationChecksums
  >;
  const actualNames = readdirSync(migrationsPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (
    actualNames.length !== expectedNames.length ||
    actualNames.some((name, index) => name !== expectedNames[index])
  ) {
    throw new Error("Local Prisma migration names do not match the manifest.");
  }

  return expectedNames.map((name) => {
    const sql = readFileSync(join(migrationsPath, name, "migration.sql"));
    const checksum = createHash("sha256").update(sql).digest("hex");
    if (checksum !== expectedMigrationChecksums[name]) {
      throw new Error(`Local Prisma migration checksum mismatch: ${name}`);
    }
    return { name, checksum };
  });
}
