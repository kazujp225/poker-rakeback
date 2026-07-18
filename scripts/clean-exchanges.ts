async function main() {
  throw new Error(
    "このスクリプトは無効化されています。旧交換申請を削除すると交換予約の台帳だけが残るため、監査データを保持してください。",
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
