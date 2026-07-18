import { redirect } from "next/navigation";

export default function LegacyPointExchangesPage() {
  redirect("/admin/point-purchases");
}
