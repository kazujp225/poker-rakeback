import { ACCENT, BORDER, INK } from "@/lib/theme";

export default function PlayerPageLoading() {
  return (
    <div
      className="min-h-[calc(100dvh-7rem)] w-full px-4 py-10 lg:px-6"
      style={{ background: "var(--canvas)", color: INK }}
      role="status"
      aria-live="polite"
      aria-label="ページを読み込み中"
    >
      <div className="mx-auto max-w-3xl lg:max-w-none">
        <div
          className="h-10 w-48 animate-pulse rounded-md motion-reduce:animate-none"
          style={{ background: "rgba(var(--overlay-rgb),0.1)" }}
        />
        <div
          className="mt-3 h-4 w-36 animate-pulse rounded motion-reduce:animate-none"
          style={{ background: "rgba(var(--overlay-rgb),0.06)" }}
        />
        <div
          className="mt-10 rounded-lg border p-6"
          style={{ borderColor: BORDER }}
        >
          <div className="flex items-center gap-3">
            <div
              className="h-5 w-5 animate-spin rounded-full border-2 border-transparent motion-reduce:animate-none"
              style={{ borderTopColor: ACCENT }}
              aria-hidden="true"
            />
            <p className="text-[13px] font-bold opacity-65">読み込み中...</p>
          </div>
          <div className="mt-6 space-y-3" aria-hidden="true">
            <div className="h-3 w-full animate-pulse rounded bg-[rgba(var(--overlay-rgb),0.07)] motion-reduce:animate-none" />
            <div className="h-3 w-4/5 animate-pulse rounded bg-[rgba(var(--overlay-rgb),0.07)] motion-reduce:animate-none" />
            <div className="h-12 w-full animate-pulse rounded-md bg-[rgba(var(--overlay-rgb),0.05)] motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </div>
  );
}
