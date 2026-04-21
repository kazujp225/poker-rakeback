# DESIGN.md — Poker Room Staff Management System

> This file defines the design system for AI agents implementing the UI.
> Prioritize clarity for Japanese operational UI on both mobile and desktop browsers.

---

## 1. Visual Theme & Atmosphere

- **Design Direction**: Clean, trustworthy, modern Japanese business UI
- **Density**: Medium-density operational interface, optimized for quick reading and fast interaction
- **Keywords**: clear, practical, friendly, trustworthy, lightweight
- **Reference Style**: SmartHR-like information clarity + freee-like softness
- **Avoid**: overly decorative consumer UI, heavy gaming aesthetics, visually noisy casino style

---

## 2. Color Palette & Roles

### Primary
- **Primary**: `#2864f0`
- **Primary Hover**: `#285ac8`
- **Primary Active**: `#1e46aa`

### Semantic
- **Success**: `#00963c`
- **Warning**: `#ffb91e`
- **Danger**: `#dc1e32`

### Neutral
- **Text Primary**: `#323232`
- **Text Secondary**: `#595959`
- **Text Disabled**: `#8c8989`
- **Border**: `#d6d6d6`
- **Background**: `#f8f9fb`
- **Surface**: `#ffffff`
- **Subtle Surface**: `#f0f4fa`

### Accent
- **Promotion Accent**: `#06c755`  
  Use sparingly only for promotion-related modules or highlighted CTA areas, not as the main operational UI color.

---

## 3. Typography Rules

### 3.1 Japanese Font Stack

Preferred system-first stack for operational UI:

```css
font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Hiragino Sans", "Yu Gothic", YuGothic, "Meiryo", sans-serif;
```

Alternative if webfonts are intentionally used:

```css
font-family: "Noto Sans JP", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
```

### 3.2 Latin Font Stack

Use the same stack as above.  
Do not introduce decorative Latin fonts.

### 3.3 Type Scale

| Role | Size | Weight | Line Height | Letter Spacing | Notes |
|------|------|--------|-------------|----------------|------|
| H1 | 28px | 700 | 1.35 | 0.01em | page title |
| H2 | 22px | 700 | 1.4 | 0.01em | section title |
| H3 | 18px | 700 | 1.4 | 0.01em | subsection title |
| Body | 16px | 400 | 1.6 | 0.01em | default text |
| Small | 14px | 400 | 1.6 | 0.01em | labels, help text |
| Caption | 12px | 400 | 1.5 | 0.02em | metadata |

### 3.4 Japanese Typography Rules

- **Body line-height**: `1.6`
- **Heading line-height**: `1.35` to `1.4`
- **Body letter-spacing**: `0.01em`
- **Small text letter-spacing**: `0.02em`
- **Use case**: prioritize readability in Japanese over compactness

### 3.5 Line Break / Kinsoku

Use these defaults where appropriate:

```css
overflow-wrap: break-word;
line-break: strict;
```

Do not allow obviously awkward line breaks around Japanese punctuation in major headings or labels.

### 3.6 OpenType Features

Use only when useful:

```css
font-feature-settings: "kern" 1;
```

Do not apply `palt` globally to all body text.

---

## 4. Component Stylings

### Buttons

**Primary Button**
- Background: `#2864f0`
- Text: `#ffffff`
- Border: `1px solid #2864f0`
- Hover Background: `#285ac8`
- Border Radius: `8px`
- Height: `44px`
- Padding: `0 16px`
- Font Size: `14px`
- Font Weight: `700`

**Secondary Button**
- Background: `#ffffff`
- Text: `#2864f0`
- Border: `1px solid #2864f0`
- Border Radius: `8px`
- Height: `44px`

**Danger Button**
- Background: `#dc1e32`
- Text: `#ffffff`
- Border Radius: `8px`

### Inputs

- Background: `#ffffff`
- Border: `1px solid #d6d6d6`
- Focus Border: `1px solid #2864f0`
- Border Radius: `8px`
- Height: `44px`
- Padding: `0 12px`
- Font Size: `16px`
- Text Color: `#323232`
- Placeholder Color: `#8c8989`

### Cards

- Background: `#ffffff`
- Border: `1px solid #e7e7e7`
- Border Radius: `12px`
- Padding: `16px`
- Shadow: `0 2px 8px rgba(0, 0, 0, 0.06)`

### Tables

- Header Background: `#f0f4fa`
- Row Background: `#ffffff`
- Border: `1px solid #e7e7e7`
- Header Text: `#323232`
- Body Text: `#595959`

### Status Tags

- Active: blue tint
- Success: green tint
- Warning: yellow tint
- Error: red tint
- Use soft backgrounds with strong readable text

---

## 5. Layout Principles

### Spacing Scale

| Token | Value |
|-------|-------|
| XS | 4px |
| S | 8px |
| M | 12px |
| L | 16px |
| XL | 24px |
| XXL | 32px |

### Container

- Content max width: `560px` (all roles, mobile-first center layout)
- Standard page horizontal padding: `16px`

### Grid

- All roles: single-column vertical layout (smartphone-first)
- Tablet/PC: same single-column layout, centered with max-width constraint

### Layout Guidance

- **All roles are smartphone-first** — design for 375px viewport, scale up gracefully
- Prioritize vertical flow and single-column layout for all screens
- Keep critical action buttons visible without excessive scrolling
- Bottom tab navigation for all roles (no sidebar navigation)

---

## 6. Depth & Elevation

| Level | Shadow | Usage |
|-------|--------|------|
| 0 | none | flat surfaces |
| 1 | `0 1px 3px rgba(0,0,0,0.05)` | inputs, low-emphasis cards |
| 2 | `0 2px 8px rgba(0,0,0,0.06)` | cards, dropdowns |
| 3 | `0 8px 24px rgba(0,0,0,0.12)` | modals, overlays |

Do not overuse shadows.  
Prefer borders and spacing first.

---

## 7. Do's and Don'ts

### Do
- use a clean Japanese business UI style
- keep mobile interaction simple and tap-friendly
- maintain consistent spacing rhythm
- use explicit visual hierarchy for work status and point status
- make admin screens dense enough to be useful, but not cramped
- use blue as the main operational color

### Don't
- do not use flashy casino-like gradients or neon styling for core operational screens
- do not use tiny text below 12px
- do not compress line-height below 1.5 for Japanese body text
- do not use multiple accent colors aggressively
- do not make player flows depend on long forms or multi-step complexity unless necessary

---

## 8. Responsive Behavior

### Breakpoints

| Name | Width |
|------|-------|
| Mobile | `<= 767px` |
| Tablet | `768px - 1023px` |
| Desktop | `>= 1024px` |

### Touch Targets

- Minimum interactive target: `44px x 44px`

### Smartphone-First Behavior (All Roles)

- **All screens are smartphone-first** — player, shop staff, and admin alike
- Main actions should be large and easy to tap with one hand
- Long tables should collapse into cards or stacked rows
- Use bottom tab navigation (not sidebar) for all roles
- Admin screens use the same single-column mobile layout — no multi-column panels
- Filtering uses bottom sheet or accordion, not sidebar filters

---

## 9. Agent Prompt Guide

### Quick Tokens

```txt
Primary: #2864f0
Primary Hover: #285ac8
Danger: #dc1e32
Success: #00963c
Text Primary: #323232
Text Secondary: #595959
Border: #d6d6d6
Background: #f8f9fb
Surface: #ffffff
Font: -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Hiragino Sans", "Yu Gothic", YuGothic, "Meiryo", sans-serif
Body: 16px / 1.6
Radius: 8px buttons/inputs, 12px cards
```

### Implementation Guidance for AI Agents

When generating UI:
- **smartphone-first for ALL roles** (player, shop staff, admin)
- single-column layout, bottom tab navigation, max-width 560px
- use a SmartHR/freee-inspired Japanese SaaS feel
- avoid overdesign
- keep typography readable in Japanese
- build reusable UI primitives for buttons, inputs, cards, tables, and status tags
