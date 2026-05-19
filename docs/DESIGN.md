# DESIGN.md -- Poker Room Staff Management System

> AIエージェントがUIを実装するためのデザインシステム定義。
> ダークテーマ、エディトリアル・ポーカーマガジン風のビジュアル。
> モバイルファーストの日本語運用UI。

---

## 1. ビジュアルテーマ

- **デザイン方向性**: ダークテーマ、エディトリアル・ポーカーマガジン風
- **密度**: 中密度の運用インターフェース。素早い読み取りと操作を重視
- **キーワード**: ダーク、シャープ、マガジン風、高コントラスト、ミニマル
- **避けるもの**: 白背景のSaaS風UI、ネオンギラギラのカジノ風、過度な装飾

---

## 2. カラーパレット

### ブランドトークン (`src/lib/theme.ts`)

| トークン | 値 | 用途 |
|---------|-----|------|
| `INK` | `#FFF8F6` | テキスト色（本文・見出し） |
| `DARK` | `#1A1A1A` | ダークアクセント・ボタン背景 |
| `PINK` | `#E8192C` | プライマリアクセント（CTA・アクティブ状態・ブランドカラー） |
| `SURFACE_MUTED` | `#374151` | ミュート面・disabled背景 |
| `SURFACE_TRANSPARENT` | `transparent` | 透明面 |
| `SURFACE_SECONDARY` | `#22262E` | セカンダリ面（入力背景・テーブルヘッダー・hover状態） |
| `SURFACE_DARK` | `#0B0E11` | 最も暗い面（ページ背景） |
| `BORDER` | `transparent` | 既定ボーダー（透明） |

### 背景色

| 場所 | 値 |
|------|-----|
| ページ全体 | `#0B0E11` |
| ヘッダー | `rgba(11,14,17,0.95)`（半透明） |
| ボトムナビ | `#14171C` |
| モーダル | `#1a1d21` |
| 入力フィールド | `#22262E` |
| テーブルヘッダー | `#22262E` |

### セマンティック色

| 用途 | 背景 | ボーダー | テキスト |
|------|------|---------|---------|
| Info | `#1E2A4A` | `#3B72E8` | `#93B5FF` |
| Success | `#1A3A2A` | `#00963c` | `#4ADE80` |
| Warning | `#374151` | `#4B5563` | `#9CA3AF` |
| Danger | `#3A1A1E` | `#dc1e32` | `#FCA5A5` |

### テキスト色

| 用途 | 値 |
|------|-----|
| 本文（明） | `#FFF8F6`（INK） |
| 見出し・ラベル | `#E5E7EB` |
| 補助テキスト | `#9CA3AF` |
| プレースホルダー | `#8c8989` |
| 非アクティブ | `#6B7280` |
| ナビ非アクティブ | `rgba(255,255,255,0.4)` - `rgba(255,255,255,0.55)` |

### Toast色

| Tone | 背景 | テキスト |
|------|------|---------|
| info | `#2864f0` | white |
| success | `#00963c` | white |
| warning | `#4B5563` | `#E5E7EB` |
| danger | `#dc1e32` | white |

---

## 3. タイポグラフィ

### 3.1 フォントスタック

**日本語本文（システムフォント）:**
```css
font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Hiragino Sans", "Yu Gothic", YuGothic, "Meiryo", sans-serif;
```

**英語見出し（`headingEn` トークン）:**
```typescript
{
  fontFamily: '"Noto Sans JP", sans-serif',
  fontStyle: "normal",
  fontWeight: 600,
  letterSpacing: "0.02em",
  lineHeight: 1.1,
}
```

`headingEn`はページタイトル・セクション見出しの英語表記に使う。装飾的な存在感を持つ。

### 3.2 タイプスケール

| 用途 | サイズ | Weight | 備考 |
|------|--------|--------|------|
| ヒーロー見出し | `clamp(52px, 18vw, 104px)` | 600 | `headingEn` 適用。トップページ等 |
| ページ見出し(大) | `clamp(36px, 12vw, 56px)` | 600 | `headingEn` 適用。ログイン・サインアップ等 |
| セクション見出し | `clamp(32px, 10vw, 48px)` | 600 | `headingEn` 適用 |
| サブセクション | `clamp(22px, 7vw, 32px)` | 600 | `headingEn` 適用 |
| カード見出し | `18px` | 700 | `#E5E7EB` |
| 本文 | `14px` - `16px` | 400 | INK or `#9CA3AF` |
| ラベル(小) | `12px` - `13px` | 700 | |
| タブラベル(EN) | `9px` | 900 | tracking `0.12em` |
| タブラベル(JP) | `11px` | 700 | |
| バッジ | `9px` - `10px` | 900 | tracking `0.08em` - `0.14em` |

### 3.3 日本語テキストルール

- 本文の `line-height`: `1.6` 以上を推奨
- 英語見出し（`headingEn`）の `line-height`: `1.1`
- `overflow-wrap: break-word; line-break: strict;` を適用

---

## 4. コンポーネントスタイル

### Button (`src/components/ui/button.tsx`)

ベース: `rounded-[2px]`, `font-bold`, `disabled:opacity-50`

| Variant | 背景 | テキスト | ボーダー | Hover |
|---------|------|---------|---------|-------|
| primary | `#E8192C` | white | `#E8192C` | `#CC0000` |
| secondary | transparent | `#E8192C` | `#E8192C` | bg `#22262E` |
| danger | `#dc1e32` | white | `#dc1e32` | opacity-90 |
| ghost | transparent | `#E5E7EB` | none | bg `#22262E` |

サイズ:
- sm: `h-9 px-3 text-[13px]`
- md: `h-11 px-4 text-[14px]`
- lg: `h-14 px-5 text-[15px]`

**特殊ボタン**（ログイン・CTA等）: `rounded-full` を使う場合あり

### Input (`src/components/ui/input.tsx`)

- 背景: `#22262E`
- テキスト: `#E5E7EB`
- プレースホルダー: `#8c8989`
- ボーダー: `1px solid #374151`
- フォーカス: `border-[#E8192C] ring-1 ring-[#E8192C]`
- 高さ: `h-11`
- 角丸: `rounded-[2px]`
- Font Size: `16px`（モバイルでのズーム防止）
- Disabled: `bg-[#374151]`

Select / Textarea も同じベーススタイル。

### Card (`src/components/ui/card.tsx`)

- 背景: `transparent`
- ボーダー: `transparent`
- 角丸: `rounded-[3px]`
- パディング: `16px`
- 影: `0 2px 8px rgba(0,0,0,0.06)`
- 見出し: `text-[18px] font-bold text-[#E5E7EB]`
- 説明: `text-[14px] text-[#9CA3AF]`

### Modal (`src/components/ui/modal.tsx`)

- バックドロップ: `bg-black/70`
- 背景: `#1a1d21`
- 角丸: `rounded-[3px]`
- 影: `0 8px 24px rgba(0,0,0,0.5)`
- 見出し: `text-[18px] font-bold text-[#E5E7EB]`
- 本文: `text-[14px] text-[#9CA3AF]`
- Escキーで閉じる、背景クリックで閉じる

### DataTable (`src/components/ui/table.tsx`)

- 外枠ボーダー: `1px solid #2A2E36`
- 角丸: `rounded-[3px]`
- ヘッダー背景: `#22262E`
- ヘッダーテキスト: `#E5E7EB`, `font-bold`
- セル: `text-[14px] text-[#9CA3AF]`
- 行ボーダー: `border-[#2A2E36]`

### StatusTag (`src/components/ui/status-tag.tsx`)

- 角丸: `rounded-[1px]`
- 高さ: `h-6`
- フォント: `text-[12px] font-bold`

| Tone | 背景 | テキスト |
|------|------|---------|
| neutral | `#22262E` | `#9CA3AF` |
| info | `#1E2A4A` | `#93B5FF` |
| success | `#dff5e6` | `#00772f` |
| warning | `#f0f0f0` | `#555555` |
| danger | `#fbe0e4` | `#a51826` |

### Alert (`src/components/ui/alert.tsx`)

- 左ボーダー: `3px`
- 角丸: `rounded-[2px]`
- フォント: `text-[14px]`
- セマンティック色は上記「セマンティック色」テーブル参照

### Toast (`src/components/ui/toaster.tsx`)

- 位置: 画面右下 (`bottom-4 right-4`)
- 角丸: `rounded-[2px]`
- フォント: `text-[14px] font-bold`
- 影: `0 8px 24px rgba(0,0,0,0.12)`
- 4秒後に自動消去

### SeatMap (`src/components/ui/seat-map.tsx`)

- ポーカーテーブルの上面図（横長楕円）
- ディーラーは上部中央
- Seat 1 = ディーラー右から時計回り
- 座席は `rounded-full border-2` の円形
- 6席 / 8席 / 9席 / 10席レイアウト対応
- タップで座席選択

### StatusPill (`src/components/ui/status-pill.tsx`)

- `rounded-full px-2.5 py-0.5`
- `text-[10px] font-black tracking-[0.08em]`

---

## 5. レイアウト

### コンテナ

- コンテンツ最大幅: `560px`（全ロール共通）
- 水平パディング: `16px`
- `mx-auto` で中央配置

### ページ構造（AppFrame）

```
[ヘッダー] sticky top-0, h-14, 半透明背景
  ├ ロゴ（PBアイコン + POKER BANANA + ロール名）
  └ 右側アクション

[メインコンテンツ] max-w-[560px], mx-auto
  └ pb-[72px]（ボトムナビ分の余白）

[ボトムナビ] fixed bottom-0, bg #14171C
  └ タブ: 英語ラベル(9px) + 日本語ラベル(11px)
  └ アクティブタブ: 上部ボーダー PINK色、テキスト PINK + INK
  └ 非アクティブ: rgba白の半透明テキスト
```

### グリッド

- 全ロール: シングルカラム縦スクロール（スマートフォンファースト）
- タブレット/PC: 同じシングルカラム、max-widthで中央配置
- トップページのみ: デスクトップでサイドバー付き2カラムレイアウト

### スペーシング

Tailwind CSS のユーティリティをそのまま使用。特別なトークンは定義していない。
よく使われる値: `p-4`, `px-4`, `py-3`, `gap-2`, `gap-3`, `gap-4`, `mb-4`, `mt-2`

---

## 6. 深度とエレベーション

| レベル | Shadow | 用途 |
|--------|--------|------|
| 0 | none | フラットな面（カード既定） |
| 1 | `0 2px 8px rgba(0,0,0,0.06)` | カード |
| 2 | `0 8px 24px rgba(0,0,0,0.12)` | Toast |
| 3 | `0 8px 24px rgba(0,0,0,0.5)` | モーダル |

ダークテーマのため影は控えめ。ボーダーと背景色の差で階層を表現する。

---

## 7. やること / やらないこと

### やること
- ダークテーマを一貫して維持する
- PINK (`#E8192C`) をアクセント・CTAに使う
- 英語見出し (`headingEn`) でマガジン風の存在感を出す
- モバイルでのタップ操作を容易にする（h-11以上のタッチターゲット）
- 入力フィールドは `16px` 以上でモバイルズームを防ぐ
- `rounded-[2px]` - `rounded-[3px]` の控えめな角丸を基本にする
- 背景色の層（`#0B0E11` → `#14171C` → `#1a1d21` → `#22262E`）で奥行きを作る

### やらないこと
- 白背景・ライトテーマのUIを作らない
- 大きな角丸 (`rounded-xl` 等) を多用しない（例外: CTA等の `rounded-full`）
- ネオンやグロウ効果を使わない
- `12px` 未満のテキストは最小限にする（バッジ・タブラベルのみ許容）
- 日本語本文の `line-height` を `1.5` 以下にしない
- 複数のアクセント色を攻撃的に使わない

---

## 8. レスポンシブ

### ブレークポイント

| 名前 | 幅 |
|------|-----|
| Mobile | `<= 767px` |
| Tablet | `768px - 1023px` |
| Desktop | `>= 1024px` |

### タッチターゲット

- 最小インタラクティブ要素: `44px x 44px`（ボタン高さ `h-11` = 44px）

### スマートフォンファースト（全ロール共通）

- 全画面スマートフォンファースト -- プレイヤー・店舗スタッフ・管理者とも同じ
- メインアクションは片手でタップ可能なサイズ
- ボトムタブナビゲーション（サイドバーは使わない）
- 管理画面もシングルカラム・モバイルレイアウト
- フィルタリングはボトムシートまたはアコーディオン

---

## 9. エージェント向けクイックリファレンス

### カラートークン

```txt
INK (テキスト):          #FFF8F6
DARK (ダークアクセント):  #1A1A1A
PINK (プライマリ):       #E8192C
SURFACE_MUTED:           #374151
SURFACE_SECONDARY:       #22262E
SURFACE_DARK:            #0B0E11
BORDER:                  transparent

ページ背景:              #0B0E11
ヘッダー背景:            rgba(11,14,17,0.95)
ボトムナビ背景:          #14171C
モーダル背景:            #1a1d21
入力背景:                #22262E
```

### 実装ガイド

UI生成時のルール:
- **ダークテーマ必須** -- ページ背景は `#0B0E11`、テキストは `#FFF8F6`
- **全ロール、スマートフォンファースト** -- シングルカラム、ボトムタブ、max-width `560px`
- **`headingEn`** を英語ページ見出しに適用（`clamp()` でレスポンシブサイズ指定）
- **PINK (`#E8192C`)** をプライマリアクション・アクティブ状態・ブランド要素に使う
- 角丸は `rounded-[2px]` - `rounded-[3px]` を基本とする
- 既存の UIコンポーネント (`src/components/ui/`) を再利用する
- 日本語の可読性を最優先にする
