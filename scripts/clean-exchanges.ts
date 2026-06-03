import { db } from "../src/lib/db";

async function main() {
  console.log("Cleaning point_exchange_requests table...");
  const res = await db.pointExchangeRequest.deleteMany({});
  console.log(`Deleted ${res.count} records from point_exchange_requests.`);
}

main()
  .catch(console.error)
  .finally(() => db.$disconnect());
