"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const GAP = 8;
/** 反転してもスクロールしても、最低限これだけは見えるようにする高さ。 */
const MIN_VISIBLE_HEIGHT = 120;

/**
 * ヘッダーのボタン直下に開くポップオーバーの位置決め。
 * 左右は画面内に収め、下に入りきらず上のほうが広ければ上開きに反転し、
 * それでも足りなければ max-height + スクロールで全項目に到達できるようにする。
 *
 * 返り値の ref はポップオーバー本体（position: absolute）に付ける。
 * その親要素（position: relative）をアンカーとして扱う。
 */
export function useAnchoredMenu(open: boolean, align: "start" | "end") {
  const menuRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({});
  // scroll(capture) / resize は連続で飛んでくるので、実際に値が変わったときだけ再レンダーする。
  const lastRef = useRef<{ left: number; top: number | undefined; maxHeight: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      lastRef.current = null;
      setStyle({});
      return;
    }

    const position = () => {
      const menu = menuRef.current;
      const anchor = menu?.parentElement;
      if (!menu || !anchor) return;

      const anchorBounds = anchor.getBoundingClientRect();
      const width = menu.getBoundingClientRect().width;
      // clientHeight は max-height で切られた後の値なので、素の高さは scrollHeight で測る。
      const naturalHeight = menu.scrollHeight;

      const preferred = align === "start" ? anchorBounds.left : anchorBounds.right - width;
      const left = Math.max(
        GAP,
        Math.min(preferred, document.documentElement.clientWidth - width - GAP),
      );

      const spaceBelow = window.innerHeight - anchorBounds.bottom - GAP * 2;
      const spaceAbove = anchorBounds.top - GAP * 2;
      const flipUp = naturalHeight > spaceBelow && spaceAbove > spaceBelow;
      const maxHeight = Math.max(flipUp ? spaceAbove : spaceBelow, MIN_VISIBLE_HEIGHT);

      const next = {
        left: left - anchorBounds.left,
        top: flipUp ? -(Math.min(naturalHeight, maxHeight) + GAP) : undefined,
        maxHeight,
      };
      const last = lastRef.current;
      if (last && last.left === next.left && last.top === next.top && last.maxHeight === next.maxHeight) return;
      lastRef.current = next;
      setStyle({ ...next, right: "auto", overflowY: "auto" });
    };

    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, align]);

  return { menuRef, style };
}
