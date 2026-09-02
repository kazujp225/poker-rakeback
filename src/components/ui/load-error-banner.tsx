"use client";

type LoadErrorBannerProps = {
  message: string;
  onRetry: () => void;
  disabled?: boolean;
};

/**
 * 一覧取得の失敗を「0件」として見せないための共通バナー。
 *
 * 認可エラーやDB障害が空リストに見えると、承認漏れが運用上検知できない。
 */
export function LoadErrorBanner({ message, onRetry, disabled }: LoadErrorBannerProps) {
  return (
    <div
      role="alert"
      className="mb-4 flex flex-col gap-3 rounded-[3px] border border-[color:var(--danger-ink)] bg-[color:var(--tone-danger-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-[13px] font-bold text-[color:var(--tone-danger-ink)]">{message}</p>
      <button
        type="button"
        disabled={disabled}
        onClick={onRetry}
        className="min-h-11 shrink-0 rounded-[3px] border border-[color:var(--danger-ink)] px-4 text-[12px] font-black tracking-[0.1em] text-[color:var(--tone-danger-ink)] disabled:opacity-50"
      >
        再試行
      </button>
    </div>
  );
}
