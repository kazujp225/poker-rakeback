import { NextResponse } from "next/server";
import { getContentSections } from "@/lib/actions/content-sections";

// 管理画面で編集した表示枠の名称・並び順をプレイヤー画面/LPへ即時反映する
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    return NextResponse.json(await getContentSections());
  } catch {
    return NextResponse.json([]);
  }
}
