import { redirect } from "next/navigation";
import { AdminFrame } from "./admin-frame";
import { AuthError, requireAdmin } from "@/lib/auth/require-role";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof AuthError && (error.statusCode === 401 || error.statusCode === 403)) {
      redirect("/login");
    }
    throw error;
  }
  return <AdminFrame>{children}</AdminFrame>;
}
