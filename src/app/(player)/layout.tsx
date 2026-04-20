import { PlayerFrame } from "./player-frame";

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  return <PlayerFrame>{children}</PlayerFrame>;
}
