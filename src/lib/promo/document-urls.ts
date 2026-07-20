import { getSupabaseAdmin, KYC_BUCKET } from "@/lib/supabase-storage";

const DOCUMENT_URL_TTL_SECONDS = 15 * 60;

export async function createPromoDocumentUrlMap(paths: string[]) {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  const urls = new Map<string, string>();
  if (uniquePaths.length === 0) return urls;

  try {
    const { data } = await getSupabaseAdmin()
      .storage
      .from(KYC_BUCKET)
      .createSignedUrls(uniquePaths, DOCUMENT_URL_TTL_SECONDS);

    data?.forEach((result, index) => {
      const path = result.path ?? uniquePaths[index];
      if (path && result.signedUrl) urls.set(path, result.signedUrl);
    });
  } catch {
    // 署名URLをまとめて取得できない場合は、各API URLへフォールバックする。
  }

  return urls;
}
