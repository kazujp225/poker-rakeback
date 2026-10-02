import { redirect } from "next/navigation";
import { AdminFrame } from "./admin-frame";
import { ShopFrame } from "@/app/(shop)/shop-frame";
import { AuthError, requireAdminOrShopStaff } from "@/lib/auth/require-role";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    const user = await requireAdminOrShopStaff();
    if (user.role === "shop_staff") {
      return <ShopFrame>{children}</ShopFrame>;
    }
  } catch (error) {
    if (error instanceof AuthError && (error.statusCode === 401 || error.statusCode === 403)) {
      redirect("/login");
    }
    throw error;
  }
  return <AdminFrame>{children}</AdminFrame>;
}
