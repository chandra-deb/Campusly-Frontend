# Chat & Assistant Visual System Design Spec

**Date:** 2026-12-27  
**Status:** Locked (ready for phased implementation)  
**Visual Reference:** [2026-12-27-chat-assistant-visual-system-preview.html](./2026-12-27-chat-assistant-visual-system-preview.html) (standalone interactive preview of the locked palette, screens, type scale, and 44px touch targets; Plus Jakarta Sans is embedded so it renders with the locked typeface offline. All screens and the "After" panel use only the locked tokens; the "Before" panel intentionally keeps legacy values for comparison)  
**Scope:** All chat and assistant surfaces under `src/modules/chat/` (25 files: Inbox, Group Room, DM, Personal Assistant DM, Group Info, Scheduled, Create Group, Join, and all chat/assistant components and sheets)  
**Platforms:** Shared single-trunk H5 (`npm run build:h5`) + Android `app-plus` (`npm run build:android`)

---

## 1. Problem Statement & Core Principles

An audit of `src/modules/chat/` at 430×932 and 360×800 viewports found:

- **Color fragmentation:** 163 unique hex values, 13 ad-hoc gradients, 107 `rgba()` declarations, foreign purple AI surfaces competing with red/black/amber/blue CTAs, and neon rainbow avatars.
- **Unreadable mobile typography:** 29 unique `font-size` values, with 400+ declarations in `15–23rpx` collapsing to **7.2–11.0px** at 360px phone width.
- **Undersized touch targets:** Interactive controls ranging from **11px to 39px** tall (chips 21–27px, scheduled buttons 31px, inline links 11–12px, alert close 21px).
- **Shape & shadow noise:** 21 distinct `border-radius` values and 54 `box-shadow` declarations.
- **Unloaded brand font:** `Plus Jakarta Sans` is declared in `src/styles/design-tokens.scss` but never loaded in the app, falling back to system fonts.

### Guiding Principles

1. **One conversation language:** The Campusly Assistant is a native participant in conversations—not a purple outsider and not a harsh black utility icon. Humans and the assistant share the exact same crisp white bubble/card base (`#FFFFFF`, `1px solid #E8E4DE`).
2. **Warm Blush alignment with Campusly:** Match the existing warm blush/apricot visual DNA already used on `src/modules/student/pages/home.vue` and `src/modules/student/components/activity-strip.vue` (`#FFF1EE`, `#FFE8E1`, `#FFF5F2`), paired with warm porcelain/stone neutrals instead of cool zinc or pure black.
3. **Preserve the authentic signature gradient:** Keep `linear-gradient(135deg, #E63946 0%, #FF8C42 100%)` bright and untouched—never darken `#FF8C42` into muddy brown/rust. Solve normal-text contrast by moving long outgoing chat messages onto a soft Warm Blush surface (`#FFF0EB` with `#1C1917` text, **15.7:1**), freeing the signature gradient for primary CTAs, Send, unread badges, and the Assistant sparkle mark.
4. **Restrained semantic color:** Status colors appear only on compact pills, `3px` left accent bars, and lightweight warning/error callouts—never full-bleed colored cards.
5. **Fixed `px` legibility & 44px touch floor:** Because `src/manifest.json` sets `"transformPx": false` and all chat pages are WebView `.vue` files, fixed `px` tokens render consistently across H5 and Android `app-plus` without shrinking below 12px on 360px phones or bloating on desktop.

---

## 2. Locked Color System — Direction 1: Warm Blush

All tokens will live in a single module stylesheet (`src/modules/chat/styles/chat-tokens.scss`) exposed as both SCSS variables and CSS custom properties on the chat root container.

### 2.1 Neutrals (8 Tokens)

Warm stone/porcelain neutrals harmonize with the red-to-orange brand gradient and pass WCAG AA across every surface pairing.

| Token | Value | Contrast | Usage |
|---|---|---|---|
| `--chat-ink` | `#1C1917` | 17.5:1 on white, 16.1:1 on canvas | Primary text, headings, active filter chips |
| `--chat-ink-secondary` | `#57534E` | 7.6:1 on white, 7.0:1 on canvas | Secondary body text, sender names, subtitles, icons |
| `--chat-muted` | `#6E6862` | 5.5:1 on white, 5.1:1 on canvas, 4.8:1 on soft | Timestamps, metadata, placeholders, section kickers |
| `--chat-surface` | `#FFFFFF` | — | Cards, incoming bubbles, assistant cards, sheets, headers |
| `--chat-page` | `#F6F5F3` | — | Chat room and list page canvas |
| `--chat-soft` | `#F2EFEA` | — | Composer/search fills, neutral pills, quoted message blocks, target chips |
| `--chat-border` | `#E8E4DE` | — | Default 1px card/bubble/input/button hairline borders |
| `--chat-divider` | `#F0ECE7` | — | Internal list row dividers and section separators |

### 2.2 Brand & Gradients (6 Colors + 2 Gradients)

| Token | Value | Contrast / Notes | Usage |
|---|---|---|---|
| `--chat-brand-red` | `#E63946` | Signature start | Unread count pills/dots, focus-visible ring, active accents |
| `--chat-brand-orange` | `#FF8C42` | Signature end | Gradient endpoint only (never standalone text color) |
| `--chat-brand-ink` | `#C82333` | 5.6:1 on white, 5.1:1 on blush | Brand text links (`View source`, `Go to question`, interactive text CTAs) |
| `--chat-blush` | `#FFF0EB` | 15.7:1 with `--chat-ink` | **Your own outgoing message bubbles**, soft brand-tinted highlights |
| `--chat-blush-border` | `#F6D4C8` | Hairline | Outgoing bubble border, pinned Assistant row border, Assistant icon tile border |
| `--chat-blush-subtle` | `#FFF2ED` | Subtle wash | Assistant icon squircle fill, light hover/pressed brand tint |
| `--chat-gradient-signature` | `linear-gradient(135deg, #E63946 0%, #FF8C42 100%)` | Exact Campusly brand | Send arrow button, `+` compose button, Assistant `✦` SVG glyph, decorative brand accents, active underlines |
| `--chat-gradient-cta` | `linear-gradient(135deg, #E63946 0%, #F05B3D 58%, #FF8C42 100%)` | Exact endpoints, richer mid-stop + `text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22)` | Primary CTA buttons (`Approve & Post`, `Create group`, `Invite people`, `Resume`, `Run Now`, `Open group`) |

**Brand usage rules:**
- Primary CTA buttons always use `--chat-gradient-cta` with `#FFFFFF` bold text (one unified primary button style across every chat and assistant screen).
- Secondary buttons always use `#FFFFFF` with `1px solid #E8E4DE` and `--chat-ink` / `--chat-ink-secondary` text.
- Destructive buttons always use the Semantic Danger pair (never the brand gradient).
- Active filter chips (`All`, `Groups`, `Direct`) use `--chat-ink` (`#1C1917`) with `#FFFFFF` text so they do not compete with primary CTAs.

### 2.3 Semantic States (4 Pairs)

Used strictly for compact status pills, thin (`3px`) left accent strips on paused/warning cards, and small inline notices. Card bodies remain `#FFFFFF`.

| State | Text (`fg`) | Surface (`bg`) | Border | Contrast | Usage |
|---|---|---|---|---|---|
| **Success** | `#0F6E47` | `#ECFDF3` | `#C7EEDB` | 5.96:1 | `Answer`, `Registered`, `Delivered`, `Completed` |
| **Warning** | `#9A4D08` | `#FEF7E6` | `#F5DFA8` | 5.72:1 | `Confirming`, `Not decided`, `Needs approval`, `Paused`, `Waiting`, `Leader` tag, partial delivery warning |
| **Danger** | `#B42318` | `#FEF2F2` | `#F7CECC` | 6.01:1 | `Conflict`, `Failed`, destructive buttons (`Cancel`, `Remove`, `Discard`) |
| **Neutral** | `#57534E` | `#F2EFEA` | `#E8E4DE` | 6.65:1 | `Passed on`, `Private`, `AI` badge, neutral source/metadata pills |

### 2.4 Avatars (Tonal Editorial Pastels + Native Assistant Mark)

Replaces saturated rainbow gradients and grayscale blocks with five soft, equal-lightness tonal washes so lists remain instantly scannable without visual noise.

| Swatch | Background | Text | Contrast |
|---|---|---|---|
| Coral | `#FDECE8` | `#B53029` | 5.36:1 |
| Apricot | `#FDEFD9` | `#9E4A16` | 5.38:1 |
| Sage | `#E6F5EF` | `#1E6B52` | 5.69:1 |
| Slate | `#E8F1F8` | `#2B5B84` | 6.26:1 |
| Stone | `#EFECE8` | `#57534E` | 6.48:1 |

- **People avatars:** Circular (`border-radius: 50%`), deterministic hash across the 5 tonal swatches.
- **Group avatars:** Squircle (`border-radius: 13px` / `10px` / `9px` by size), deterministic hash across the 5 tonal swatches, bold uppercase initials (also replaces the inconsistent `#` icon in the Invite sheet).
- **Campusly Assistant avatar:** Squircle filled with `--chat-blush-subtle` (`#FFF2ED`), `1px solid var(--chat-blush-border)` (`#F6D4C8`), containing an inline SVG 4-point sparkle `✦` filled with `linear-gradient(135deg, #E63946, #FF8C42)`. No purple gradient, no black placeholder `L`, and no green "online" dot.

### 2.5 Explicit Visual Removals

- All AI violet colors (`#5B4BD6`, `#7C6CF0`, `#EDE9FE`, `#F5F3FF`, and purple box-shadows).
- All saturated rainbow avatar gradients (bright pink, purple, electric blue, bright teal).
- Legacy drifted `#FF6B5E` coral stops on text-bearing buttons and chat bubbles.
- Giant purple Personal Assistant hero card and giant dark-black "NEEDS YOUR ANSWER" card on the Inbox.
- Full-bleed green, yellow, or blue tinted message/scheduled cards.
- Info blue (`#5B8DEF` / `#1D4ED8`) inside chat status cards (`Passed on` uses the Neutral pair).

---

## 3. Locked Typography System

### 3.1 Font Family & Self-Hosted Loading

- **Decision:** Self-host **`Plus Jakarta Sans`** (Latin WOFF2: either one variable-weight file covering `200–800`, ~26 KB, or five static weights `400, 500, 600, 700, 800`, ~57 KB total) locally inside the app bundle (via local WOFF2 assets in `src/static/fonts/` or `@fontsource/plus-jakarta-sans` bundled by Vite) with `font-display: swap`.
- **Rationale:** Matches `DESIGN.md` and `src/styles/design-tokens.scss`, eliminates runtime external font requests, and renders identically offline in both H5 and Android `app-plus` APK builds.
- **Fallback stack:** `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif`.

### 3.2 Six-Step Fixed `px` Type Scale (Strict 12px Floor)

Replaces all 29 raw `rpx` font sizes across `src/modules/chat/`. **No text anywhere in chat/assistant UI may render below `12px`.**

| Token | Size / Line-Height | Weight | Tracking | Usage |
|---|---|---|---|---|
| `--chat-text-title` | `24px` / `30px` (1.25) | `800` | `-0.025em` | Page headers (`Messages`, `Scheduled`, `Create group`, `Join`) |
| `--chat-text-heading` | `18px` / `24px` (1.33) | `700` | `-0.015em` | Proposal titles, bottom-sheet headers, modal titles, empty-state titles |
| `--chat-text-subhead` | `16px` / `22px` (1.38) | `700` *(or `400` in inputs)* | `-0.01em` | Conversation row titles, room header title, card headings; **`16px` regular on `<input>` / `<textarea>`** to prevent mobile Safari/WebView auto-zoom on focus |
| `--chat-text-body` | `15px` / `22px` (1.47) | `400` (`500` strong) | `0` | Chat bubbles, assistant answers, notice previews, form descriptions |
| `--chat-text-label` | `13px` / `18px` (1.38) | `600` (`500` subtext) | `0` | Sender names, conversation preview lines, filter/suggestion chips, source chips, compact links |
| `--chat-text-meta` | `12px` / `16px` (1.33) | `500` / `600` | `+0.01em` (`+0.05em` uppercase) | Timestamps, member counts, section kickers (`GROUPS · 4`), status pills, `AI` & `Leader` badges |

---

## 4. Locked Control Sizes, Geometry & Elevation

### 4.1 Standardized Control Tiers (Strict 44×44px Minimum Tap Target)

Every interactive control must provide at least a **44×44px** hit area (either natively or via wrapper padding / pseudo-element hit expansion without inflating visual chrome).

| Control Tier | Visual Height | Min Hit Area | Horizontal Padding | Typography | Radius | Usage |
|---|---|---|---|---|---|---|
| **Primary CTA (`lg`)** | `48px` | `48px` | `20px` | `15px` · `700` | `12px` | Proposal approvals, sheet submit CTAs, `Create group`, `Invite people`, `Open group` |
| **Standard Action (`md`)** | `40px` | `44px` | `16px` (`14px` sec) | `15px` · `600`/`700` (`--chat-text-body`) | `12px` | Scheduled card actions (`Resume`, `Edit`, `Cancel`), `New chat`, segmented tabs (`Group` / `Assistant`, `Upcoming` / `History`) |
| **Chip / Pill (`sm`)** | `34px` | `44px` | `14px` | `13px` · `600` | `999px` | Filter chips (`All`, `Groups`, `Direct`), suggestion chips, `Scheduled` link pill, pause-duration chips |
| **Icon Button (`icon`)** | `40×40px` | `44×44px` | centered (`20px` icon) | — | `50%` (or `12px` for `+`) | Back, More `···`, Refresh, Close `×`, Composer Send `↑`, New Group `+` |
| **Inline Action Link** | `32px` | `44px` | `4px` (`10px` top/bottom) | `13px` · `700` | `8px` | `Go to question`, `View source`, `Edit`, `Remove`, `Expand`, `Discard` |
| **Text Input / Search** | `44px` min | `44px` | `14px` | `16px` · `400` | `12px` (`999px` composer/search) | Search bar, composer textarea, form inputs |

### 4.2 Avatar Sizes (3 Tokens)

| Size | Dimensions | Squircle Radius (Groups / AI) | Circle (People) | Initials Font | Usage |
|---|---|---|---|---|---|
| **List (`md`)** | `44×44px` | `13px` | `50%` | `15px` · `800` (`--chat-text-body`) | Inbox rows, member rows, picker rows |
| **Header (`sm`)** | `36×36px` | `10px` | `50%` | `13px` · `700` (`--chat-text-label`) | Room top bar, sheet headers, PA header |
| **Stream (`xs`)** | `30×30px` | `9px` | `50%` | `12px` · `700` (`--chat-text-meta`) | Chat stream incoming & assistant message rows |

Avatar initials, button labels and every other text run use only the six `--chat-text-*` tokens from §3.2; there is no off-scale size (no `11px` or `14px` text anywhere).

### 4.3 Spacing Rhythm (4px Grid)

- Page horizontal padding: `16px` (capped at `$app-content-max-width: 900px` on wide viewports; top/bottom insets always preserve `var(--app-safe-top, env(safe-area-inset-top, 0px))` and `var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))`).
- Standard card internal padding: `16px` (compact strips/rows: `12px 14px`).
- Section gap: `16px`; stacked cards gap: `12px`.
- Message stream spacing: `4px` between consecutive messages from the same sender; `14px` between different senders.

### 4.4 Border Radii (4 Tokens — Replaces 21 Values)

| Token | Value | Usage |
|---|---|---|
| `--chat-radius-sm` | `8px` | Inline quote blocks, small badges (`AI`, `Leader`), target group chips |
| `--chat-radius-md` | `12px` | Buttons, inputs, notice preview boxes, compact alert strips, segmented controls |
| `--chat-radius-lg` | `16px` | Cards, message bubbles (`4px` tail on sender corner); bottom sheets use `20px 20px 0 0` |
| `--chat-radius-pill` | `999px` | Filter chips, status pills, composer/search bars, circular buttons & people avatars |

### 4.5 Elevation (3 Tiers — Replaces 54 Box Shadows)

| Token | Rule | Usage |
|---|---|---|
| `--chat-elev-flat` | `border: 1px solid #E8E4DE; box-shadow: none;` | Default for ~90% of UI: list cards, bubbles, assistant cards, proposal cards, scheduled cards |
| `--chat-elev-lift` | `0 4px 16px rgba(28, 25, 23, 0.06)` | Floating composer bar, sticky footers, popovers, bottom sheets |
| `--chat-elev-cta` | `0 6px 16px rgba(230, 57, 70, 0.22)` | Primary gradient CTA buttons and composer Send button only |

### 4.6 Semantics, Keyboard & Focus Baseline

- Replace direct clickable `<view @click>` controls with native `<button>` elements where uni-app supports them, or add `role="button"`, `tabindex="0"`, Enter/Space handlers, and `aria-label` on all icon-only controls (`+`, back, close, send, refresh, more).
- Apply a consistent visible focus ring across all interactive elements (matching `home.vue` and `social-writing.scss`):
  ```scss
  outline: 2px solid #E63946;
  outline-offset: 2px;
  ```

---

## 5. Screen-by-Screen Application Summary

1. **Inbox (`inbox.vue`):** Replace the tall purple PA banner with a native pinned white row (Campusly sparkle avatar, `AI` neutral tag, `Scheduled` chip). Replace the giant black "NEEDS YOUR ANSWER" box with a single compact warm amber strip (`#FEF7E6`, `1px solid #F5DFA8`). Unify header controls so actions do not wrap, give group/DM rows 44px tonal pastel avatars, and drop redundant "Direct message" subcopy under the Direct Messages section.
2. **Group Room & DM (`room.vue`, `message-bubble.vue`, `assistant-reply.vue`, `composer.vue`):** Outgoing bubbles use Warm Blush (`#FFF0EB`, `1px solid #F6D4C8`, `#1C1917` text). Incoming and Assistant replies share the crisp white `#FFFFFF` card surface with compact semantic status pills (`Answer`, `Confirming`, `Passed on`). Gate mock voice capture behind mock mode; upgrade draft-reply header controls and suggestion chips to 44px hit targets and 13–15px typography.
3. **Personal Assistant Room (`personal-proposal-card.vue`, `personal-reply.vue`, `personal-report-card.vue`):** Render notice previews through `MarkdownBody`, map internal IDs/lowercase badges (`#201`, `attendance`) to human labels, use crisp white proposal cards with `--chat-gradient-cta` primary actions and semantic warning boxes, and review multi-proposal supersede copy ("rev 2").
4. **Group Info (`group-info.vue`, `leader-panel/*`):** Replace the placeholder black `L` avatar with the Campusly sparkle icon, fix `.settings-note` overlap in `assistant-settings.vue`, elevate knowledge/conflict actions from tiny plain links to proper 44px buttons (danger styling on `Remove`, confirmation/undo on conflict resolution), and keep settings discoverable.
5. **Scheduled (`scheduled.vue`):** Replace the broken `up-icon name="refresh"` with a valid icon/SVG, replace full yellow/purple cards with crisp white cards + `3px` left semantic border, deduplicate dependency/paused copy, and style partial failures (`2/3 delivered · 1 failed`) with Warning/Danger pills instead of green success styling.
6. **Secondary Screens (`create-group.vue`, `join.vue`, invite & knowledge sheets):** Standardize all primary submit buttons to `--chat-gradient-cta` (`48px`), fix save-to-knowledge picker group metadata (`room.vue`), unify the invite-sheet group avatar with tonal squircle initials, and size the join-link input appropriately.

---

## 6. Deferred Implementation Plan & Verification Criteria

When implementation begins (in follow-up PRs on `development`):

1. **Pass 1 — Tokens, Font & P0 Fixes:** Add `src/modules/chat/styles/chat-tokens.scss`, self-host `Plus Jakarta Sans` WOFF2, and resolve all P0 bugs (voice gate, scheduled refresh icon, `L` mark + settings overlap, Markdown notice previews, save-picker metadata, internal ID/copy leaks).
2. **Pass 2 — Unified Visual Foundation Rollout:** Migrate all 25 chat/assistant files to `chat-tokens.scss` (Warm Blush palette, 6-step `px` typography, 44px touch targets, 4 radii, 3 elevations, tonal avatars, semantic buttons & focus rings).
3. **Pass 3 — Screen Hierarchy & Polish:** Apply the Inbox top compression, Group Info Assistant IA improvements, PA proposal/Scheduled copy cleanup, and unified assistant-memory vocabulary.

### Required Verification Before Merge

- `npm run type-check && npm test && npm run test:push`
- `npm run build:android` (since font assets and shared styles/shell touch cross-platform packaging)
- Headless Chrome verification in mock mode at **430×932** and **360×800** across Student, Leader, and President roles confirming:
  - Zero horizontal overflow
  - Zero leaf text nodes under `12px`
  - Zero interactive controls under `44px` tap target height
  - Before/after comparison screenshots attached to the PR (not committed to git)
