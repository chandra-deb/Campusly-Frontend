# Chat & Assistant Visual System Implementation Plan

**Goal:** Apply the locked Warm Blush visual system, self-hosted Plus Jakarta Sans, fixed-px type scale, 44px touch targets, and P0 UI fixes across every chat/assistant surface.

**Architecture:** A single token module (`src/modules/chat/styles/chat-tokens.scss`) provides SCSS variables, CSS custom properties, and shared mixins. Each chat/assistant Vue file imports it and migrates its scoped styles; shared primitives (avatar, sheet, markdown, bubbles, composer) are updated first, then assistant panels and pages. Behavioural P0 fixes stay narrowly scoped and covered by tests.

**Tech Stack:** uni-app Vue 3 `<script setup>`, SCSS, uview-plus, Node test runner, headless Chrome CDP.

**Spec:** `docs/superpowers/specs/2026-12-27-chat-assistant-visual-system-design.md`

## Tasks
1. Add `chat-tokens.scss`, extract self-hosted Plus Jakarta Sans WOFF2, wire `@font-face`, global chat token vars, and focus ring.
2. Migrate primitives (avatar, sheet, action sheet, mention picker, markdown, role sheet, activity group card) and add tonal avatars + assistant SVG mark.
3. Migrate message bubble, assistant reply, composer (voice capture gated to mock mode), and room (save picker metadata + stylings).
4. Migrate personal-assistant components (reply/report/typing/proposal: Markdown notice previews, human labels, gradient CTAs, semantic pills/warnings, copy cleanup).
5. Migrate leader-panel components (44px actions, danger Remove, conflict confirmation, settings overlap fix) and group-info (assistant mark, invite avatar, primary CTAs).
6. Migrate inbox, scheduled, create-group, join (hierarchy, semantic cards, refresh icon, 44px controls).
7. Add source/P0 tests; run type-check, unit tests, build:h5, build:android, and headless Chrome audits at 430×932 and 360×800 across Student/Leader/President roles.
