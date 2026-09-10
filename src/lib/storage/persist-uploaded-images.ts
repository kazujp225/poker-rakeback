import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { removeStorageObjects } from "@/lib/supabase-storage";

function withPlayerLock<T>(
  playerId: string,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM players WHERE id = ${playerId} FOR UPDATE`;
    return operation(tx);
  }, { isolationLevel: "ReadCommitted" });
}

/** A rejected COMMIT response does not prove that the database rolled back. */
export async function persistUploadedImages<T>(options: {
  kind: "kyc" | "promo";
  playerId: string;
  imageKeys: Array<string | undefined>;
  write: (tx: Prisma.TransactionClient) => Promise<T>;
  findSaved: (tx: Prisma.TransactionClient) => Promise<T | null>;
}): Promise<T> {
  try {
    return await withPlayerLock(options.playerId, options.write);
  } catch (error) {
    let saved: T | null;
    try {
      // Wait for the original writer's lock before taking a fresh read snapshot.
      // Read by the preallocated record ID even if review has cleared its keys.
      saved = await withPlayerLock(options.playerId, options.findSaved);
    } catch {
      // Keep uncertain objects for the existing orphan reconciliation workflow.
      // Do not include image paths, personal data or connection errors in this log.
      console.error("[uploads] persistence outcome is unknown; images retained", { kind: options.kind });
      throw error;
    }
    if (saved !== null) return saved;

    if (!(await removeStorageObjects(options.imageKeys))) {
      console.error("[uploads] unused image cleanup requires reconciliation", { kind: options.kind });
    }
    throw error;
  }
}
