import "dotenv/config";
import { db } from "../src/lib/db";

async function main() {
  const id = "cmpz86aaj00072amjuvslgcdv";
  const record = await db.estimateResponse.findUnique({
    where: { id },
  });
  console.log("RECORD_START");
  console.log(JSON.stringify(record, null, 2));
  console.log("RECORD_END");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
