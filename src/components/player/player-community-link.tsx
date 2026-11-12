"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/toaster";
import {
  createMyCommunityLinkCode,
  getMyCommunityLink,
  unlinkMyCommunity,
} from "@/lib/actions/community-link";
import { BORDER, INK, PINK } from "@/lib/theme";
import { formatJst, withJstLabel } from "@/lib/time/format";

type LinkStatus = { memberNumber: string; linked: boolean; linkedAt: string | null };
type IssuedCode = { code: string; expiresAt: number };

const STATUS_POLL_MS = 5000;

function remainingLabel(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * マイページの「コミュニティ連携」カード。
 * 会員番号の表示、紐づけ用の確認コードの発行、連携の解除を行う。
 */
export function PlayerCommunityLink() {
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [confirmingUnlink, setConfirmingUnlink] = useState(false);
  const mounted = useRef(true);

  const loadStatus = useCallback(async () => {
    try {
      const result = await getMyCommunityLink();
      if (!mounted.current) return;
      if (!result.success) {
        setLoadError(true);
        return;
      }
      setLoadError(false);
      setStatus(result.data);
      // コミュニティ側でコードが使われたら、表示中のコードを片付ける。
      if (result.data.linked) setIssued(null);
    } catch {
      if (mounted.current) setLoadError(true);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void loadStatus();
    return () => {
      mounted.current = false;
    };
  }, [loadStatus]);

  // コードの表示中だけ、残り時間を進めつつ、連携が完了したかを定期的に確かめる。
  useEffect(() => {
    if (!issued) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(() => void loadStatus(), STATUS_POLL_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [issued, loadStatus]);

  const remaining = issued ? issued.expiresAt - now : 0;
  const activeCode = issued && remaining > 0 ? issued : null;

  const issueCode = async () => {
    setBusy(true);
    try {
      const result = await createMyCommunityLinkCode();
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      setNow(Date.now());
      setIssued({ code: result.data.code, expiresAt: new Date(result.data.expiresAt).getTime() });
    } catch {
      toast("確認コードの発行に失敗しました", "danger");
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    setBusy(true);
    try {
      const result = await unlinkMyCommunity();
      if (!result.success) {
        toast(result.error, "danger");
        return;
      }
      toast("コミュニティとの連携を解除しました", "success");
      setConfirmingUnlink(false);
      await loadStatus();
    } catch {
      toast("連携の解除に失敗しました", "danger");
    } finally {
      setBusy(false);
    }
  };

  const buttonClass =
    "inline-flex min-h-11 items-center justify-center rounded-full border-2 px-6 py-3 text-[14px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50";
  const buttonStyle = { borderColor: BORDER, background: "transparent", color: INK };

  return (
    <section
      className="rounded-[6px] border px-6 py-6 mb-6 lg:mb-0"
      style={{ borderColor: "rgba(var(--overlay-rgb),0.1)", background: "transparent" }}
      aria-label="コミュニティ連携"
    >
      <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>
        COMMUNITY
      </p>
      <h2 className="text-[18px] font-bold mb-1">コミュニティ連携</h2>
      <p className="text-[13px] opacity-70 mb-4">
        コミュニティサイトと連携すると、ポイント残高と獲得合計をコミュニティでも確認できます。
      </p>

      {!status ? (
        <div className="text-[13px] font-bold">
          {loadError ? (
            <>
              <p>取得できませんでした</p>
              <button type="button" className="mt-1 underline" onClick={() => void loadStatus()}>
                再読み込み
              </button>
            </>
          ) : (
            <p>取得中</p>
          )}
        </div>
      ) : (
        <>
          <dl className="mb-4">
            <dt className="text-[11px] font-bold opacity-70">会員番号</dt>
            <dd className="text-[22px] font-black tabular-nums tracking-[0.04em]" data-no-translate>
              {status.memberNumber}
            </dd>
          </dl>

          {status.linked ? (
            <>
              <p className="text-[14px] font-bold">連携済み</p>
              {status.linkedAt && (
                <p className="mt-1 text-[12px] opacity-70">
                  連携日時：{withJstLabel(formatJst(status.linkedAt))}
                </p>
              )}
              {confirmingUnlink ? (
                <div className="mt-4">
                  <p className="text-[13px] font-bold">
                    連携を解除すると、コミュニティでポイントとランクが表示されなくなります。解除しますか？
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button
                      type="button"
                      className={buttonClass}
                      style={{ ...buttonStyle, borderColor: PINK, color: PINK }}
                      disabled={busy}
                      onClick={() => void unlink()}
                    >
                      解除する
                    </button>
                    <button
                      type="button"
                      className={buttonClass}
                      style={buttonStyle}
                      disabled={busy}
                      onClick={() => setConfirmingUnlink(false)}
                    >
                      やめる
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${buttonClass} mt-4`}
                  style={buttonStyle}
                  onClick={() => setConfirmingUnlink(true)}
                >
                  連携を解除
                </button>
              )}
            </>
          ) : (
            <>
              {activeCode ? (
                <div className="mb-4 rounded-[6px] border px-4 py-4" style={{ borderColor: BORDER }}>
                  <p className="text-[11px] font-bold opacity-70">確認コード</p>
                  <p
                    className="mt-1 text-[30px] font-black tabular-nums tracking-[0.12em]"
                    data-no-translate
                    aria-live="polite"
                  >
                    {activeCode.code}
                  </p>
                  <p className="mt-1 text-[12px] font-bold" style={{ color: PINK }}>
                    有効期限まで <span data-no-translate>{remainingLabel(remaining)}</span>
                  </p>
                  <p className="mt-2 text-[12px] leading-5 opacity-70">
                    コミュニティサイトのマイページで、このコードを入力してください。コードは1回だけ使えます。他の人には教えないでください。
                  </p>
                </div>
              ) : (
                issued && (
                  <p className="mb-4 text-[13px] font-bold" style={{ color: PINK }}>
                    確認コードの有効期限が切れました。もう一度発行してください。
                  </p>
                )
              )}
              <button
                type="button"
                className={buttonClass}
                style={buttonStyle}
                disabled={busy}
                onClick={() => void issueCode()}
              >
                {activeCode ? "確認コードを再発行" : "確認コードを発行"}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
