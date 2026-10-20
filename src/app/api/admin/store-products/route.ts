import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { getStoreProducts } from "@/lib/actions/store-products";
import { getRooms } from "@/lib/actions/master";
import { apiErrorResponse } from "@/lib/api/error-response";

export async function GET() {
  try {
    await requireAdmin();
    const [products, rooms] = await Promise.all([getStoreProducts(), getRooms()]);
    return NextResponse.json({ products, rooms }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse("admin.store-products", error, "商品を取得できませんでした。再取得してください。");
  }
}
