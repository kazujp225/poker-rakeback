import { redirect } from "next/navigation";
import { PlayerFrame } from "./player-frame";
import { AuthError, requirePlayer } from "@/lib/auth/require-role";

export default async function PlayerLayout({ children }: { children: React.ReactNode }) {
  try {
    await requirePlayer();
  } catch (error) {
    if (error instanceof AuthError && (error.statusCode === 401 || error.statusCode === 403)) {
      redirect("/login");
    }
    throw error;
  }
  return <PlayerFrame>{children}</PlayerFrame>;
}
