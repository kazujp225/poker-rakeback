import { redirect } from "next/navigation";
import { ShopFrame } from "./shop-frame";
import { AuthError, requireShopStaffForPasswordChange } from "@/lib/auth/require-role";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireShopStaffForPasswordChange();
  } catch (error) {
    if (error instanceof AuthError && (error.statusCode === 401 || error.statusCode === 403)) {
      redirect("/login");
    }
    throw error;
  }
  return <ShopFrame>{children}</ShopFrame>;
}
