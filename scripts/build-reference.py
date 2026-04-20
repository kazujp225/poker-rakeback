#!/usr/bin/env python3
"""somuchpoker.com から取得したHTMLから、Promotions と Online Poker の2セクションだけを抽出し、
プロモーション / 広告枠 としてダミー化した静的HTMLを public/reference/index.html に出力する。
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "original.html"
OUT = ROOT / "public" / "reference" / "index.html"


def find_section(html: str, section_id: str):
    anchor = f'id="{section_id}"'
    ai = html.find(anchor)
    start = html.rfind("<section", 0, ai)
    i = start
    depth = 0
    while i < len(html):
        open_idx = html.find("<section", i)
        close_idx = html.find("</section>", i)
        if close_idx == -1:
            return None, None
        if open_idx != -1 and open_idx < close_idx:
            depth += 1
            i = open_idx + len("<section")
        else:
            depth -= 1
            if depth == 0:
                return start, close_idx + len("</section>")
            i = close_idx + len("</section>")
    return None, None


def rewrite_asset_paths(fragment: str) -> str:
    # Next.js の画像最適化URL (/_next/image?url=...) を somuchpoker.com 経由の絶対URLに
    fragment = re.sub(
        r'(src|srcSet)="/_next/image\?',
        r'\1="https://somuchpoker.com/_next/image?',
        fragment,
    )
    # /assets/... は somuchpoker.com 絶対URLへ
    fragment = re.sub(
        r'(src|href)="(/assets/[^"]+)"',
        r'\1="https://somuchpoker.com\2"',
        fragment,
    )
    # /news/... などの内部リンクは無効化（# に）
    fragment = re.sub(r'href="/[^"#][^"]*"', 'href="#"', fragment)
    return fragment


def _card(title: str, body: str, gradient_css: str, badge_label: str, date_label: str) -> str:
    return f'''
<a class="group flex flex-col overflow-hidden rounded-md bg-white shadow-black/5 transition-all hover:shadow-md focus-visible:shadow-md md:rounded-lg" href="#" style="color:inherit;text-decoration:none;">
  <div class="aspect-video w-full flex-shrink-0" style="background:{gradient_css};display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;text-transform:uppercase;letter-spacing:.08em;font-size:13px;">
    {badge_label}
  </div>
  <span class="mt-[-20px] inline-block w-fit rounded-tr-lg bg-white px-3 pt-1 text-xs font-semibold text-primary" style="color:#CD191E;">{date_label}</span>
  <div class="flex flex-col gap-1 px-3 pb-3 pt-2 md:gap-2 md:px-4 md:pb-4">
    <h3 class="line-clamp-3 !p-0 text-sm font-semibold leading-snug sm:text-base md:font-bold" style="color:#1a1a1a;">{title}</h3>
    <p class="text-xs line-clamp-2" style="color:#666;">{body}</p>
  </div>
</a>'''


def dummy_promotion_cards() -> str:
    items = [
        ("マニラ春キャンペーン 2026", "特定レート稼働で最大+500pt"),
        ("ソウル渡航サポート", "往復航空券＋宿泊をポイントで"),
        ("週末限定 レーキバック30%", "2/5 NL 以上で適用"),
        ("新規プレイヤー登録ボーナス", "3,000pt プレゼント"),
    ]
    return "\n".join(
        _card(t, b, "linear-gradient(135deg,#CD191E,#7a0f11)", "PROMOTION", "2026.04.20")
        for t, b in items
    )


def dummy_ad_cards() -> str:
    items = [
        ("JOPT Manila 2026 タイアップ", "アジア最大級トーナメント"),
        ("APT Taipei 2026", "アジアポーカーツアー 台北大会"),
        ("POKER QUEST 公式", "アミューズメントとの連携企画"),
        ("大型トーナメント広告枠 #4", "スポンサー募集中"),
    ]
    return "\n".join(
        _card(t, b, "linear-gradient(135deg,#1e46aa,#2864f0)", "AD SLOT", "PR")
        for t, b in items
    )


def main():
    html = SRC.read_text(encoding="utf-8")

    # Promotions セクション抽出
    p_s, p_e = find_section(html, "promotions")
    promotions_html = html[p_s:p_e]

    # セクション内カードグリッドを探し、中身を差し替え
    grid_pat = re.compile(
        r'(<div class="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-4 lg:grid-cols-4">)(.*?)(</div></div></section>)',
        re.S,
    )
    promotions_html = grid_pat.sub(
        lambda m: m.group(1) + dummy_promotion_cards() + m.group(3),
        promotions_html,
    )
    # 見出しは「Promotions」→「プロモーション」に（sectionTitle部分）
    promotions_html = promotions_html.replace("Promotions</h2>", "プロモーション</h2>")

    # Online Poker セクション抽出
    o_s, o_e = find_section(html, "online-poker")
    online_html = html[o_s:o_e]

    # タブパネル等の複雑な要素が含まれているので、セクション丸ごとシンプルな構造に置換する。
    # id="online-poker" ~ </section> を 丸ごと軽いマークアップで代替
    online_replacement = f'''
<section id="online-poker" class="relative w-full overflow-x-clip" style="background:#1f1f23;">
  <div class="container relative z-[2] flex w-full flex-col px-2 pb-8 pt-6 lg:px-16">
    <div class="flex items-center justify-center gap-2 pb-4 lg:pb-8 lg:pt-4">
      <h2 class="py-0 font-sans-condensed text-[28px] font-black uppercase italic md:text-[40px]" style="color:#fff;">広告枠</h2>
    </div>
    <div class="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {dummy_ad_cards()}
    </div>
    <p class="text-center text-xs mt-6" style="color:rgba(255,255,255,0.6);">※ 上記カードはダミー表示です。実際の広告枠は管理画面から入稿されます。</p>
  </div>
</section>'''

    # Promotion → プロモ、OnlinePoker → 広告枠 で構成
    body_inner = promotions_html + online_replacement
    body_inner = rewrite_asset_paths(body_inner)

    # CSS / フォントのリンク（headに入れる）
    head_links = """
<link rel="stylesheet" href="/reference/css/5745165da94eb633.css"/>
<link rel="stylesheet" href="/reference/css/a1ed6ada1229d935.css"/>
"""
    # フォントpreload
    font_names = [
        "00fdcae33bd19bfb", "3b9e3e3b4da8ad75", "3f5b539fed9ff056",
        "401215e97cc1d4d1", "63f7cde5186e14f6", "82e8aa91e5a95f24",
        "8bdedd1c38566edd", "91faf783acd2a4c6", "9901b6baaaeae6e2",
        "99474f8df90164c5", "9b27551530bb430c", "9be499ffd906ec7b",
        "a12dc28e27c7dbb1", "a184d39fdc5b7a94", "b5c400f61dc53d51",
        "c2134beba6d3dac6", "d816db2522c8c4b0", "ebd0e01c112f307d",
        "f0bf488e3499bf2c", "f557d23f624abccc",
    ]
    font_preloads = "\n".join(
        f'<link rel="preload" href="/reference/fonts/{n}.p.ttf" as="font" crossorigin="" type="font/ttf"/>'
        for n in font_names
    )

    # CSS内の url(/_next/static/media/xxx) を /reference/fonts/xxx に書き換えるため
    # 別途CSS copyは public/reference/css にされているが、中身の参照も修正する
    for css_name in ("5745165da94eb633.css", "a1ed6ada1229d935.css"):
        p = ROOT / "public" / "reference" / "css" / css_name
        text = p.read_text(encoding="utf-8")
        new = text.replace("/_next/static/media/", "/reference/fonts/")
        if new != text:
            p.write_text(new, encoding="utf-8")

    # 簡易ヘッダ（Tailwind任意値に頼らずinline styleで明示）
    page_header = '''
<header style="background:#CD191E;color:#fff;padding:16px;">
  <div class="container mx-auto" style="display:flex;align-items:center;justify-content:space-between;">
    <a href="/" class="font-sans-condensed" style="color:#fff;text-decoration:none;font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:.05em;font-size:20px;">Poker Rakeback — Reference</a>
    <a href="/" style="color:#fff;text-decoration:underline;font-size:13px;opacity:.9;">モックへ戻る</a>
  </div>
</header>
<p class="container mx-auto" style="color:#666;font-size:12px;padding:12px 16px;">
  somuchpoker.com のビジュアルを参考にした静的HTML。プロモーション / 広告枠セクションのみを抜き出し、中身はダミー表示です。
</p>
'''

    html_out = f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Reference (somuchpoker.com 参考) — Poker Rakeback</title>
{font_preloads}
{head_links}
<style>
body {{ background: #f2f2f2; margin: 0; font-family: sans-serif; }}
.container {{ max-width: 1280px; margin: 0 auto; }}
</style>
</head>
<body>
{page_header}
<main>
{body_inner}
</main>
</body>
</html>
"""
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html_out, encoding="utf-8")
    print(f"wrote {OUT} ({len(html_out)} bytes)")


if __name__ == "__main__":
    main()
