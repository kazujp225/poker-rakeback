import { removeStorageObjects } from "@/lib/supabase-storage";

async function cleanupUnconfirmedUpload(key: string, error: unknown) {
  if (typeof error === "object" && error !== null) {
    const storageError = error as { status?: unknown; statusCode?: unknown };
    const status = typeof storageError.status === "number"
      ? storageError.status
      : typeof storageError.statusCode === "string" ? Number(storageError.statusCode) : NaN;
    // A rejected upload may refer to an existing object (including legacy 400
    // duplicate responses). Do not remove that object. A 408 is indeterminate.
    if (status >= 400 && status < 500 && status !== 408) return;
  }
  try {
    await removeStorageObjects([key]);
  } catch {
    // Preserve the upload error even if compensating cleanup is unavailable.
    // The orphan reconciliation workflow remains necessary for late writes.
    console.error("[uploads] unconfirmed upload cleanup requires reconciliation");
  }
}

/** Only for a newly generated, unpublished key, before any DB reference exists. */
export async function uploadWithCleanup<T extends { error: unknown }>(
  key: string,
  upload: () => Promise<T>,
): Promise<T> {
  let result: T;
  try {
    result = await upload();
  } catch (error) {
    await cleanupUnconfirmedUpload(key, error);
    throw error;
  }
  if (result.error) await cleanupUnconfirmedUpload(key, result.error);
  return result;
}
