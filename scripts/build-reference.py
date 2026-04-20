#!/usr/bin/env python3
"""somuchpoker.com のビジュアルを参考にした静的モバイルページを生成する。

出力:
  public/reference/index.html        一覧（モバイル1カラム）
  public/reference/promo/[1-4].html  プロモーション詳細
  public/reference/ad/[1-4].html     広告枠詳細
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "reference"

FONT_NAMES = [
    "00fdcae33bd19bfb", "3b9e3e3b4da8ad75", "3f5b539fed9ff056",
    "401215e97cc1d4d1", "63f7cde5186e14f6", "82e8aa91e5a95f24",
    "8bdedd1c38566edd", "91faf783acd2a4c6", "9901b6baaaeae6e2",
    "99474f8df90164c5", "9b27551530bb430c", "9be499ffd906ec7b",
    "a12dc28e27c7dbb1", "a184d39fdc5b7a94", "b5c400f61dc53d51",
    "c2134beba6d3dac6", "d816db2522c8c4b0", "ebd0e01c112f307d",
    "f0bf488e3499bf2c", "f557d23f624abccc",
]

PROMOTIONS = [
    {
        "slug": "1",
        "title": "マニラ春キャンペーン 2026",
        "summary": "特定レート稼働で最大 +500pt。期間中に2/5 NLで通算10時間プレイ達成でボーナス加算。",
        "date": "2026.04.20",
        "period": "2026.04.20 〜 2026.06.15",
        "rooms": "Solaire Poker Room / Metro Card Club / Resorts World Manila",
        "body": (
            "マニラ市内の提携ポーカールームでプレイした時間に応じて、円建てポイントを"
            "通常レートの最大1.5倍で付与します。期間中に2/5 NLを通算10時間プレイすると、"
            "追加で500ポイントのボーナスを獲得できます。\n\n"
            "ポイントは宿泊や食事券との交換が可能で、最低交換単位は1,000ポイントです。"
            "プロモ申込の承認と現地のプレイヤーズカード登録が前提となります。"
        ),
        "terms": [
            "プロモ申込（管理者承認）が完了していること",
            "対象店舗でのプレイヤーズカード番号登録が済んでいること",
            "達成判定はプロモ申込日から30日を1クールとする",
            "既に他のプロモとの重複取得は不可（後から有利な方が適用）",
        ],
    },
    {
        "slug": "2",
        "title": "ソウル渡航サポート",
        "summary": "往復航空券＋宿泊をポイントでプレゼント。韓国Paradise Walkerhillで稼働開始。",
        "date": "2026.04.20",
        "period": "2026.05.01 〜 2026.08.31",
        "rooms": "Paradise Casino Walkerhill",
        "body": (
            "韓国・ソウルの提携ポーカールームで初プレイを行うプレイヤー向けの渡航支援プロモです。"
            "往復航空券と2泊分のホテルをポイントで交換できます。\n\n"
            "渡航前にプロモ申込を済ませ、ソウル現地で通算15時間のプレイを達成すると"
            "交換権が付与されます。"
        ),
        "terms": [
            "初めての韓国渡航（本サービス経由）",
            "プロモ申込の管理者承認",
            "現地で通算15時間のプレイ達成",
        ],
    },
    {
        "slug": "3",
        "title": "週末限定 レーキバック30%",
        "summary": "2/5 NL以上で金〜日の稼働に対し、通常の1.3倍のレーキバックを還元。",
        "date": "2026.04.20",
        "period": "毎週 金曜0:00 〜 日曜23:59 (現地時間)",
        "rooms": "全提携店舗",
        "body": (
            "週末限定のレーキバック強化プロモ。金・土・日の稼働に対し、"
            "2/5 NL以上のレートなら通常の1.3倍のポイントを付与します。\n\n"
            "現地時間の金曜0時から日曜23時59分までの稼働が対象です。"
            "他のプロモとは併用不可で、より有利な方が自動的に適用されます。"
        ),
        "terms": [
            "対象は2/5 NL以上のキャッシュゲーム",
            "現地時間ベースで判定",
            "他プロモとの併用は不可",
        ],
    },
    {
        "slug": "4",
        "title": "新規プレイヤー登録ボーナス",
        "summary": "仮登録から30日以内にプロモ申込＆初プレイ達成で3,000ポイントプレゼント。",
        "date": "2026.04.20",
        "period": "常時開催",
        "rooms": "全提携店舗",
        "body": (
            "はじめて本サービスに登録するプレイヤー向けの入会ボーナス。"
            "仮登録後30日以内にプロモ申込→管理者承認→現地で初セッション完了の"
            "3ステップを達成すると、3,000ポイントをプレゼントします。\n\n"
            "付与されたポイントは通常ポイントと同様に、宿泊や食事券への交換に利用できます。"
        ),
        "terms": [
            "仮登録から30日以内の達成",
            "本名アルファベットとパスポート画像の整合が取れていること",
            "現地でプレイヤーズカード登録が完了していること",
        ],
    },
]

ADS = [
    {
        "slug": "1",
        "title": "JOPT Manila 2026 タイアップ",
        "summary": "アジア最大級のライブトーナメントシリーズJOPT Manila 2026とのタイアップ広告枠。",
        "sponsor": "JOPT",
        "period": "2026.06.01 〜 2026.06.15",
        "placement": "top_hero",
        "body": (
            "JOPT Manila 2026 のメインイベント開催にあわせたタイアップ広告。"
            "トップページのヒーロースロットで最大サイズ表示。出場予約・サテライト"
            "情報への外部リンクを設置できます。\n\n"
            "本モックではダミー表示ですが、実運用ではスポンサー入稿の画像と"
            "外部リンクを管理画面から差し替え可能です。"
        ),
        "terms": [
            "表示位置: トップページ ヒーロースロット",
            "クリック遷移は広告主の指定URL",
            "CTRのレポートは本格プラットフォーム化時に追加",
        ],
    },
    {
        "slug": "2",
        "title": "APT Taipei 2026",
        "summary": "アジアポーカーツアー台北大会の告知枠。サテライトへの導線を提供。",
        "sponsor": "APT",
        "period": "2026.05.10 〜 2026.05.25",
        "placement": "inline",
        "body": (
            "APT Taipei 2026 の直前プロモーション枠。インラインバナーとして"
            "プロモ一覧の間に表示され、Day1サテライトの申込ページへ誘導します。"
        ),
        "terms": [
            "表示位置: インライン（プロモ一覧の合間）",
            "期間終了後は自動で非表示",
        ],
    },
    {
        "slug": "3",
        "title": "POKER QUEST 公式",
        "summary": "ポーカーアミューズメント POKER QUEST との連携企画を紹介。",
        "sponsor": "POKER QUEST",
        "period": "通年",
        "placement": "inline",
        "body": (
            "ポーカーアミューズメント POKER QUEST との連携枠。"
            "日本国内のアミューズメントで配布される事前配布ポイントの案内を兼ねます。\n\n"
            "本格運用時はポイント2（事前配布型）機能と連動予定。"
        ),
        "terms": [
            "ポイント2（事前配布型）との連動予定",
            "本モックではポイント1のみで動作",
        ],
    },
    {
        "slug": "4",
        "title": "大型トーナメント広告枠 #4",
        "summary": "スポンサー募集中のトーナメント広告枠。タイアップ先を調整中。",
        "sponsor": "募集中",
        "period": "未定",
        "placement": "sidebar",
        "body": (
            "次期大型トーナメントとのタイアップを想定したリザーブ枠。"
            "現在スポンサー募集中のため、画像とリンク先はプレースホルダー表示です。"
        ),
        "terms": [
            "スポンサー確定後に画像・リンク差替",
        ],
    },
]


def head(title: str, extra_css: str = "") -> str:
    font_preloads = "\n".join(
        f'<link rel="preload" href="/reference/fonts/{n}.p.ttf" as="font" crossorigin="" type="font/ttf"/>'
        for n in FONT_NAMES
    )
    return f"""<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>{title}</title>
{font_preloads}
<link rel="stylesheet" href="/reference/css/5745165da94eb633.css"/>
<link rel="stylesheet" href="/reference/css/a1ed6ada1229d935.css"/>
<style>
  :root {{
    --primary: #CD191E;
    --primary-dark: #7a0f11;
    --ad-blue: #2864f0;
    --ad-blue-dark: #1e46aa;
    --bg: #f2f2f2;
    --surface: #fff;
    --text: #1a1a1a;
    --text-muted: #666;
  }}
  html, body {{
    background: var(--bg);
    margin: 0;
    color: var(--text);
    font-family: sans-serif;
  }}
  .container {{
    max-width: 560px;
    margin: 0 auto;
  }}
  .page-header {{
    background: var(--primary);
    color: #fff;
    padding: 14px 16px;
    position: sticky;
    top: 0;
    z-index: 10;
  }}
  .page-header .wrap {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    max-width: 560px;
    margin: 0 auto;
  }}
  .page-header a.brand {{
    color: #fff;
    text-decoration: none;
    font-weight: 900;
    font-style: italic;
    text-transform: uppercase;
    letter-spacing: .03em;
    font-size: 15px;
    line-height: 1.15;
  }}
  .page-header a.back {{
    color: #fff;
    text-decoration: underline;
    font-size: 12px;
    opacity: .9;
    white-space: nowrap;
  }}
  .intro {{
    color: var(--text-muted);
    font-size: 12px;
    padding: 10px 16px 4px;
    line-height: 1.6;
  }}
  .section {{
    padding: 16px;
  }}
  .section.dark {{
    background: #1f1f23;
  }}
  .section-heading {{
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 12px 0 16px;
  }}
  .section-heading h2 {{
    margin: 0;
    font-family: 'font-sans-condensed', sans-serif;
    font-weight: 900;
    font-style: italic;
    text-transform: uppercase;
    font-size: 28px;
    letter-spacing: .01em;
  }}
  .section-heading.dark h2 {{ color: #fff; }}
  .section-heading.promo h2 {{ color: var(--primary); }}
  .card-grid {{
    display: grid;
    grid-template-columns: 1fr;
    gap: 12px;
  }}
  .card {{
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--surface);
    border-radius: 12px;
    text-decoration: none;
    color: inherit;
    box-shadow: 0 2px 8px rgba(0,0,0,0.06);
    transition: transform .15s ease, box-shadow .15s ease;
  }}
  .card:active {{ transform: scale(0.98); }}
  .card .thumb {{
    aspect-ratio: 16 / 9;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .08em;
    font-size: 13px;
  }}
  .card .thumb.promo {{ background: linear-gradient(135deg, var(--primary), var(--primary-dark)); }}
  .card .thumb.ad {{ background: linear-gradient(135deg, var(--ad-blue-dark), var(--ad-blue)); }}
  .card .badge {{
    margin-top: -18px;
    align-self: flex-start;
    background: #fff;
    padding: 4px 10px 2px;
    border-top-right-radius: 8px;
    font-size: 11px;
    font-weight: 700;
    color: var(--primary);
  }}
  .card .body {{
    padding: 8px 14px 14px;
  }}
  .card h3 {{
    margin: 0 0 6px;
    font-size: 15px;
    font-weight: 700;
    color: var(--text);
    line-height: 1.4;
  }}
  .card p {{
    margin: 0;
    font-size: 12px;
    color: var(--text-muted);
    line-height: 1.5;
  }}
  .card .arrow {{
    display: block;
    text-align: right;
    color: var(--primary);
    font-weight: 700;
    font-size: 12px;
    padding: 8px 14px 12px 0;
  }}
  .section.dark .card .badge {{ color: var(--ad-blue-dark); }}
  .section.dark .card .arrow {{ color: var(--ad-blue); }}
  .section .note {{
    text-align: center;
    font-size: 11px;
    color: rgba(255,255,255,0.6);
    margin: 16px 0 0;
  }}
  /* ---- 詳細ページ ---- */
  .detail-hero {{
    aspect-ratio: 16 / 9;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-end;
    padding: 20px;
    font-family: 'font-sans-condensed', sans-serif;
  }}
  .detail-hero.promo {{ background: linear-gradient(135deg, var(--primary), var(--primary-dark)); }}
  .detail-hero.ad {{ background: linear-gradient(135deg, var(--ad-blue-dark), var(--ad-blue)); }}
  .detail-hero .eyebrow {{
    font-size: 11px;
    letter-spacing: .12em;
    text-transform: uppercase;
    opacity: .8;
    margin-bottom: 6px;
  }}
  .detail-hero h1 {{
    margin: 0;
    font-weight: 900;
    font-style: italic;
    font-size: 22px;
    line-height: 1.2;
    text-transform: uppercase;
  }}
  .detail-body {{
    padding: 18px 16px 180px; /* 下部の固定 CTA に隠れない余白 */
    background: #fff;
  }}
  .detail-body .summary {{
    color: var(--text-muted);
    font-size: 13px;
    line-height: 1.6;
    margin: 0 0 16px;
  }}
  .detail-body .meta {{
    border: 1px solid #e7e7e7;
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 16px;
  }}
  .detail-body .meta dl {{
    margin: 0;
    display: grid;
    grid-template-columns: 100px 1fr;
    row-gap: 6px;
    font-size: 12px;
  }}
  .detail-body .meta dt {{ color: var(--text-muted); }}
  .detail-body .meta dd {{ margin: 0; color: var(--text); font-weight: 600; }}
  .detail-body h2.body-h {{
    margin: 18px 0 8px;
    font-size: 15px;
  }}
  .detail-body p {{
    margin: 0 0 12px;
    font-size: 14px;
    line-height: 1.7;
    white-space: pre-wrap;
  }}
  .detail-body ul.terms {{
    padding-left: 18px;
    margin: 0;
  }}
  .detail-body ul.terms li {{
    font-size: 13px;
    color: var(--text);
    margin-bottom: 4px;
    line-height: 1.5;
  }}
  .detail-cta {{
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    background: rgba(255,255,255,0.96);
    backdrop-filter: blur(6px);
    border-top: 1px solid #e7e7e7;
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
  }}
  .detail-cta .inner {{
    max-width: 560px;
    margin: 0 auto;
  }}
  .detail-cta a {{
    display: block;
    text-align: center;
    text-decoration: none;
    border-radius: 8px;
    padding: 14px 16px;
    font-weight: 700;
    font-size: 14px;
  }}
  .detail-cta a.primary {{
    background: var(--primary);
    color: #fff;
  }}
  .detail-cta a.ad {{
    background: var(--ad-blue);
    color: #fff;
  }}
  .detail-cta .back-link {{
    display: block;
    text-align: center;
    margin-top: 10px;
    color: var(--text-muted);
    text-decoration: underline;
    font-size: 12px;
  }}
  {extra_css}
</style>
</head>
<body>
"""


def page_footer() -> str:
    return """
</body>
</html>
"""


def render_card(item: dict, kind: str) -> str:
    """kind: 'promo' | 'ad'"""
    badge = "PROMOTION" if kind == "promo" else "AD SLOT"
    date = item["date"] if kind == "promo" else "PR"
    href = f"/reference/{'promo' if kind == 'promo' else 'ad'}/{item['slug']}.html"
    return f"""
<a class="card" href="{href}">
  <div class="thumb {kind}">{badge}</div>
  <span class="badge">{date}</span>
  <div class="body">
    <h3>{item['title']}</h3>
    <p>{item['summary']}</p>
  </div>
  <span class="arrow">詳細を見る →</span>
</a>
"""


def build_index() -> str:
    html = head("Reference — Poker Rakeback")
    promo_cards = "\n".join(render_card(p, "promo") for p in PROMOTIONS)
    ad_cards = "\n".join(render_card(a, "ad") for a in ADS)

    html += """
<header class="page-header">
  <div class="wrap">
    <a class="brand" href="/">Poker Rakeback — Reference</a>
    <a class="back" href="/">モックへ戻る</a>
  </div>
</header>
<p class="intro container">
  somuchpoker.com のビジュアルを参考にした静的HTML（モバイル特化）。
  プロモーション / 広告枠 セクションのみを抜き出し、中身はダミー表示です。
</p>

<section class="section">
  <div class="section-heading promo container">
    <h2>プロモーション</h2>
  </div>
  <div class="container card-grid">
"""
    html += promo_cards
    html += """
  </div>
</section>

<section class="section dark">
  <div class="section-heading dark container">
    <h2>広告枠</h2>
  </div>
  <div class="container card-grid">
"""
    html += ad_cards
    html += """
  </div>
  <p class="note container">※ 上記カードはダミー表示です。実際の広告枠は管理画面から入稿されます。</p>
</section>
"""
    html += page_footer()
    return html


def build_detail(item: dict, kind: str) -> str:
    badge = "PROMOTION" if kind == "promo" else "AD SLOT"
    cta_label = "プロモに申し込む" if kind == "promo" else "広告主へ問い合わせる"
    cta_class = "primary" if kind == "promo" else "ad"
    title = item["title"]

    html = head(f"{title} — Poker Rakeback")
    html += f"""
<header class="page-header">
  <div class="wrap">
    <a class="brand" href="/reference/index.html">Poker Rakeback — Reference</a>
    <a class="back" href="/reference/index.html">一覧へ</a>
  </div>
</header>

<div class="detail-hero {kind}">
  <span class="eyebrow">{badge}</span>
  <h1>{title}</h1>
</div>

<article class="detail-body">
  <p class="summary">{item['summary']}</p>
  <div class="meta">
    <dl>
"""
    if kind == "promo":
        html += f"""
      <dt>期間</dt><dd>{item['period']}</dd>
      <dt>対象店舗</dt><dd>{item['rooms']}</dd>
      <dt>掲載日</dt><dd>{item['date']}</dd>
"""
    else:
        html += f"""
      <dt>期間</dt><dd>{item['period']}</dd>
      <dt>スポンサー</dt><dd>{item['sponsor']}</dd>
      <dt>配信面</dt><dd>{item['placement']}</dd>
"""
    html += """
    </dl>
  </div>
"""
    html += f"""
  <h2 class="body-h">詳細</h2>
  <p>{item['body']}</p>
  <h2 class="body-h">注意事項</h2>
  <ul class="terms">
"""
    for t in item["terms"]:
        html += f"    <li>{t}</li>\n"
    html += """
  </ul>
</article>
"""
    html += f"""
<div class="detail-cta">
  <div class="inner">
    <a class="{cta_class}" href="#">{cta_label}</a>
    <a class="back-link" href="/reference/index.html">一覧に戻る</a>
  </div>
</div>
"""
    html += page_footer()
    return html


def ensure_css_font_paths():
    # CSS内の /_next/static/media/ を /reference/fonts/ に差し替え
    for css_name in ("5745165da94eb633.css", "a1ed6ada1229d935.css"):
        p = OUT_DIR / "css" / css_name
        if not p.exists():
            continue
        text = p.read_text(encoding="utf-8")
        new = text.replace("/_next/static/media/", "/reference/fonts/")
        if new != text:
            p.write_text(new, encoding="utf-8")


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "promo").mkdir(exist_ok=True)
    (OUT_DIR / "ad").mkdir(exist_ok=True)

    ensure_css_font_paths()

    # 一覧
    (OUT_DIR / "index.html").write_text(build_index(), encoding="utf-8")
    print(f"wrote {OUT_DIR / 'index.html'}")

    # 詳細（プロモ）
    for item in PROMOTIONS:
        out = OUT_DIR / "promo" / f"{item['slug']}.html"
        out.write_text(build_detail(item, "promo"), encoding="utf-8")
        print(f"wrote {out}")

    # 詳細（広告）
    for item in ADS:
        out = OUT_DIR / "ad" / f"{item['slug']}.html"
        out.write_text(build_detail(item, "ad"), encoding="utf-8")
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
