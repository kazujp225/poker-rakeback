import { NextResponse } from "next/server";

export async function GET() {
  const checks: Record<string, string> = {};

  // Check env vars
  checks.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
    ? "set"
    : "MISSING";
  checks.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? `set (${process.env.SUPABASE_SERVICE_ROLE_KEY.slice(0, 10)}...)`
    : "MISSING";

  // Try Supabase connection
  try {
    const { getSupabaseAdmin, KYC_BUCKET } = await import(
      "@/lib/supabase-storage"
    );
    const supabase = getSupabaseAdmin();
    checks.supabaseClient = "created";

    // List buckets
    const { data: buckets, error: bucketsErr } =
      await supabase.storage.listBuckets();
    if (bucketsErr) {
      checks.listBuckets = `ERROR: ${bucketsErr.message}`;
    } else {
      checks.listBuckets = `OK (${buckets.map((b) => b.name).join(", ")})`;
      checks.kycBucketExists = buckets.some((b) => b.name === KYC_BUCKET)
        ? "YES"
        : "NO — create bucket named 'kyc' in Supabase Dashboard";
    }

    // Try listing files in kyc bucket
    const { data: files, error: filesErr } = await supabase.storage
      .from(KYC_BUCKET)
      .list("", { limit: 1 });
    if (filesErr) {
      checks.listFiles = `ERROR: ${filesErr.message}`;
    } else {
      checks.listFiles = `OK (${files.length} files)`;
    }
  } catch (err) {
    checks.supabaseClient = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
  }

  return NextResponse.json(checks, {
    headers: { "Cache-Control": "no-store" },
  });
}
