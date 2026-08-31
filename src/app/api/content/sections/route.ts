import { NextResponse } from "next/server";
import { getContentSections } from "@/lib/actions/content-sections";
import { apiErrorResponse } from "@/lib/api/error-response";

// ビルド時プリレンダを避ける（DBの無いビルド環境の 500 が焼き付くため）。
// DB直撃の回避は Cache-Control（s-maxage）でCDN側に任せる。
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getContentSections(), {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    return apiErrorResponse("api/content/sections", error);
  }
}
