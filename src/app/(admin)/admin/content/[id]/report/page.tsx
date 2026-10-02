import { requireAdminOrShopStaff } from "@/lib/auth/require-role";
import ShopPromoReportPage from "@/app/(shop)/shop/reports/[id]/page";
import AdminPromoReportPage from "./admin-report-client";

/** 管理者は全店舗、店舗スタッフは自店舗の稼働だけを同じレポートで見る。 */
export default async function PromoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminOrShopStaff();
  if (user.role === "shop_staff") {
    return <ShopPromoReportPage params={params} />;
  }
  return <AdminPromoReportPage params={params} />;
}
