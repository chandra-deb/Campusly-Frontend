# Auth Redesign + Vibrant Campus Consistency — Design Spec

**Date:** 2026-10-06
**Status:** Approved design, pending spec review
**Path:** Architectural (brainstorming skill)

## 1. Goal

Redesign the login and registration pages and make the whole app share one
visual language — same colors, sizes, spacing, and shapes — so the auth
screens belong to the same product as every other page.

**Canonical vibe:** *Vibrant Campus* (Chinese super-app aesthetic: red→orange
gradient, extra-rounded shapes, Plus Jakarta Sans), as specified in
`DESIGN.md` and tokenized in `src/styles/design-tokens.scss`.

**Problem today:** the repo has two competing vibes. Eight student pages
follow the token system; the auth pages, `home.vue`, and the uview-plus
component theme do not (`$u-primary: #3c9cff` blue, slate/blue backgrounds,
hardcoded `#1d4ed8` tabbar).

## 2. Scope (agreed with user)

- All 5 auth pages: `login.vue`, `register.vue`, `forgot-password.vue`,
  `reset-password.vue`, `verify-email.vue`.
- Worst offenders outside auth: `home.vue`; remove redundant hardcoded
  gradients in `activity-registrations.vue`.
- Depth: visual reskin + light UX improvements (no flow, field, validation-
  rule, or navigation changes).
- Brand: gradient hero with `src/static/logo.png`; placeholder brand name
  **"CAMs"** and tagline **"Your campus life, one tap away"**.
- Layout: **Option A — hero + overlapping card** (chosen via visual mockup).
- Out of scope: the 8 token-compliant student pages, backend/flow changes,
  theme switcher (only Prosperity Red is live; `DESIGN.md`'s Tech Blue and
  Premium Gold themes remain defined but unused).

## 3. Approach — "Fix the root, then reskin" (Approach A, user-approved)

Three layers: (1) align the uview-plus component theme with the brand so
on-brand rendering is the default, (2) one shared `auth-shell` component for
the auth flow, (3) reskin the worst offenders with tokens.

## 4. Design details

### 4.1 Global theme alignment

**`src/uni.scss`** — keep the existing import; reassign after it (uview-plus
theme variables are not `!default` and are consumed via `uni.scss`
precedence, so later assignments win in every compiled stylesheet):

```scss
@import 'uview-plus/theme.scss';

// Vibrant Campus — Prosperity Red (see DESIGN.md / styles/design-tokens.scss)
$u-primary: #E63946;
$u-primary-dark: #C1121F;
$u-primary-light: #FFECEC;
$u-primary-disabled: #F0A6AC;
```

**`src/App.vue`** — one global rule so `up-button type="primary"` renders the
`DESIGN.md` signature gradient everywhere without page-level `custom-style`
(exact BEM class to be confirmed against `u-button.vue`'s `bemClass` during
implementation):

```scss
.u-button--primary { background: $primary-gradient !important; }
```

Known effect: pages not touched by this work change from blue to red primary
elements. This is the goal; verify visually on the main routes.

### 4.2 `auth-shell` component

New file: `src/modules/auth/components/auth-shell.vue`

- **Props:** `title: string`, `subtitle?: string`.
- **Slots:** `default` (form body), `footer` (optional, e.g. secondary CTA).
- **Structure:**
  1. Hero block — `$primary-gradient` background, `@/static/logo.png` in a
     white rounded tile (12px radius), brand name **"CAMs"**, tagline
     **"Your campus life, one tap away"** in white / white-85%.
  2. White card overlapping the hero by −56rpx — `$radius-xl` (24px) radius,
     `$shadow-ambient`, 20px page margin — containing `title`, `subtitle`,
     then the `default` slot.
- Page background: `$background` token.
- Brand name and tagline are constants at the top of the component (single
  replacement point for the placeholder).
- No fixed hero height; it naturally compresses on the long register page.

### 4.3 Per-page changes (presentation only)

| Page | Changes |
|---|---|
| login | Shell with title "Student Login" + subhead; password visibility toggle; `@nuist.edu.cn` hint under student ID ("Your ID is your email prefix"); inline error row under the failing field using `$error`; pending-reset callout restyled with `$warning` tokens; gradient primary + outlined secondary buttons |
| register | Shell; `errorType="toast"` → inline field messages; visibility toggle on both password fields; subtitle copy corrected from the verification promise (verification is currently disabled in code) to "Create your account to join campus activities"; all fields, pickers, rules unchanged |
| forgot-password, reset-password, verify-email | Shell + tokens + inline error treatment; all logic untouched |

Validation rules, submission logic, navigation, routes, and pending-state
handling are explicitly unchanged in every page.

### 4.4 Worst offenders

**`src/modules/student/pages/home.vue`:**
- `<style scoped>` → `<style scoped lang="scss">` + `@import '@/styles/design-tokens.scss'`.
- Background slate gradient `#f6fbff → #eef3f8` → `$background`.
- Shadows `rgba(15,23,42,…)` → `$shadow-ambient`; text → `$text-primary` / `$text-secondary`; radii → `$radius-lg` / `$radius-xl`.
- Tabbar `activeColor="#1d4ed8"` → `#E63946`.
- Logout button (`up-button type="error" plain`) unchanged.

**Cleanup:** remove redundant `themeGradient` constants in
`activity-registrations.vue` (visually identical after the global fix).

## 5. Error handling

No behavioral error handling changes. Errors shift from toast/one-line
display to inline field rows (register) and a token-styled inline row (login);
all server error messages still surface exactly as before.

## 6. Verification

No test framework exists in this repo (`package.json` has none).

- `npm run type-check` (`vue-tsc --noEmit`) after each commit.
- `npm run build:h5` at the end.
- Visual pass in `npm run dev:h5`: login → register → forgot → reset →
  verify → home → activities → activity detail, checked against `DESIGN.md`
  (colors, 20px margins, 24px card radius, gradient primary buttons, pill
  inputs).

## 7. Commit plan (separate commits, in order)

1. `style: align uview-plus theme with Prosperity Red tokens` — `uni.scss` + `App.vue`
2. `feat(auth): add auth-shell component with gradient brand hero`
3. `feat(auth): reskin login page with tokens and inline errors`
4. `feat(auth): reskin register page with tokens and inline errors`
5. `style(auth): apply auth-shell to forgot/reset/verify pages`
6. `style(student): retheme home page to design tokens, fix tabbar color`
7. `refactor: drop hardcoded theme gradients covered by global theme`

## 8. Risks

- **Global theme blast radius:** every `up-button type="primary"` app-wide
  turns red. Mitigated by the verification pass; existing per-page gradient
  overrides remain visually identical.
- **Gradient `!important` on buttons:** could fight page-level
  `custom-style` backgrounds; existing custom styles already set the same
  gradient, so no visual conflict is expected — confirm during the pass.
- **Placeholder brand:** "CAMs" is a placeholder; swapping it later is a
  one-constant change in `auth-shell.vue`.
