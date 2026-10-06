# Auth Redesign + Vibrant Campus Consistency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reskin all 5 auth pages with a shared gradient-brand shell and make the uview-plus component theme, `home.vue`, and stray hardcoded colors match the Vibrant Campus design system.

**Architecture:** Three layers from the spec: (1) override uview-plus theme variables in `src/uni.scss` so every `up-*` component renders on-brand by default, plus one global gradient rule for primary buttons in `src/App.vue`; (2) a new `auth-shell.vue` component providing the Layout-A hero + overlapping card, consumed by all 5 auth pages; (3) token conversion of the worst offenders. Presentation only — zero logic, flow, route, or validation-rule changes.

**Tech Stack:** uni-app (Vue 3 + Vite), uview-plus 3.7, SCSS, vue-tsc. No test framework exists — verification is `npm run type-check`, `npm run build:h5`, and explicit visual checks in `npm run dev:h5`.

**Spec:** `docs/superpowers/specs/2026-10-06-auth-redesign-design.md`

## Global Constraints

- Canonical vibe: **Vibrant Campus** per `DESIGN.md` + `src/styles/design-tokens.scss`; those files are the source of truth.
- Primary: `#E63946`; signature gradient: `linear-gradient(135deg, #E63946, #FF8C42)` (`$primary-gradient` token); page side margin 20px (`$container-margin`); card radius 24px (`$radius-xl` / 1.5rem); font: Plus Jakarta Sans (`$font-family`).
- Brand placeholders (user-approved, keep verbatim): name **"CAMs"**, tagline **"Your campus life, one tap away"**.
- **No changes to logic, flows, routes, API calls, validation rules, or field sets** on any page. Only templates, styles, and presentation-state display.
- One separate git commit per task, message exactly as specified in each task.
- Every task runs `npm run type-check` (must exit 0) before committing.
- No new test infrastructure (spec §6: repo has none; adding one is out of scope).
- Style blocks that use tokens must be `<style scoped lang="scss">` with `@import '@/styles/design-tokens.scss';` as the first line (established pattern — see `activity-list.vue:235`).
- uni-app H5 routes for manual checks: `#/modules/auth/pages/login`, `#/modules/auth/pages/register`, `#/modules/auth/pages/forgot-password`, `#/modules/auth/pages/reset-password`, `#/modules/auth/pages/verify-email`, `#/modules/student/pages/home`, `#/modules/student/pages/activity-list`.

## Review Focus

Failure modes the spec implies that no automated test exercises — each is pinned to a task step below:

1. **SCSS precedence might not flip the theme** (uview variables could still resolve to blue `#3c9cff`) → Task 1, Step 4 asserts the primary button's computed background is the red gradient, not `#3c9cff`.
2. **The global `!important` gradient could bleed into plain/disabled/warning buttons** → Task 1, Step 4 also asserts a `plain` button keeps a white/transparent background and a disabled button keeps the disabled color.
3. **Register's `errorType` change could stop blocking submit** (if `validate()` no longer rejects, an empty form would hit the API) → Task 4, Step 4 submits an empty form and asserts inline messages appear and no success toast / network request occurs.
4. **Login's `returnUrl` redirect could be disturbed by the template rewrite** → Task 3, Step 4 asserts the `submitLogin` body and `onLoad` query handling are byte-identical in the diff, and a manual login with `?returnUrl=` lands on the target route.
5. **Pending-state banners could be lost in the shell rewrite** (reset/verify reminders are `v-if` blocks easy to drop) → Task 3 Step 4 and Task 4 Step 4 assert the `password-reset-reminder` / `verify-reminder` blocks still exist and render when their pending state is active.

---

### Task 1: Global theme alignment

**Files:**
- Modify: `src/uni.scss:1` (add override block after the existing import)
- Modify: `src/App.vue:136` (empty `<style></style>` becomes the global gradient rule)

**Interfaces:**
- Consumes: uview-plus `$u-*` theme variables (defined in `node_modules/uview-plus/theme.scss`, imported at `uni.scss:1`, not declared with `!default`, so reassignment after the import wins in every compilation).
- Produces: app-wide red primary (`$u-primary: #E63946`) and a global `.u-button--primary` gradient rule. Tasks 3–7 rely on `up-button type="primary"` rendering gradient without `custom-style`.

- [ ] **Step 1: Add theme overrides to `src/uni.scss`**

After line 1 (`@import 'uview-plus/theme.scss';`) insert:

```scss
// Vibrant Campus — Prosperity Red (see DESIGN.md / styles/design-tokens.scss)
$u-primary: #E63946;
$u-primary-dark: #C1121F;
$u-primary-light: #FFECEC;
$u-primary-disabled: #F0A6AC;
```

- [ ] **Step 2: Add the global primary-button gradient to `src/App.vue`**

Replace `<style></style>` with:

```scss
<style lang="scss">
@import '@/styles/design-tokens.scss';

/* primary buttons follow the DESIGN.md signature gradient */
.u-button--primary {
  background: $primary-gradient !important;
}
</style>
```

The `.u-button--primary` class comes from uview's `bemClass()` (`u-button.vue:178-185`, emitted when no `color` prop is passed).

- [ ] **Step 3: Type-check**

Run: `npm run type-check`
Expected: exits 0 (scss is not type-checked; this catches accidental syntax damage to App.vue).

- [ ] **Step 4: Visual verification of both failure modes from Review Focus**

Run: `npm run dev:h5`, open `#/modules/auth/pages/login` (blue before this change).
Assert:
- "Sign in" button background is `linear-gradient(135deg, #E63946, #FF8C42)` in devtools, and its color is **not** `#3c9cff`.
- "Create student account" (plain) button keeps a transparent/white background with red text — not gradient-filled.
- A disabled button (login with empty student ID → "Sign in" via keyboard? use the forgot-password page where "Send Reset Code" is disabled until a numeric ID is typed) shows `$u-primary-disabled #F0A6AC`, not blue.
- Open `#/modules/student/pages/activity-list` and confirm its explicitly-styled gradient buttons look unchanged (they hardcode the same gradient).

- [ ] **Step 5: Commit**

```bash
git add src/uni.scss src/App.vue
git commit -m "style: align uview-plus theme with Prosperity Red tokens"
```

---

### Task 2: `auth-shell` component

**Files:**
- Create: `src/modules/auth/components/auth-shell.vue`

**Interfaces:**
- Consumes: `src/styles/design-tokens.scss` tokens; `@/static/logo.png`.
- Produces (Tasks 3–5 rely on these exact names):
  - Component file `src/modules/auth/components/auth-shell.vue`, imported as `import AuthShell from '../components/auth-shell.vue';` (explicit relative import — easycom only auto-maps `up-*`/`u-*`, see `pages.json:2-8`; this matches `activity-detail.vue:24`).
  - Props: `title: string` (required), `subtitle?: string`.
  - Slots: `default` (form body, rendered inside the card), `footer` (optional, rendered after the body inside the card).
  - Module-level constants exported for later rename: `BRAND_NAME = 'CAMs'`, `BRAND_TAGLINE = 'Your campus life, one tap away'`.

- [ ] **Step 1: Create the component**

Layout A structure (per approved mockup):

```vue
<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>();

// Placeholder brand — single replacement point when the real name lands
const BRAND_NAME = 'CAMs';
const BRAND_TAGLINE = 'Your campus life, one tap away';
</script>

<template>
  <view class="auth-page">
    <view class="auth-hero">
      <image class="auth-logo" src="/static/logo.png" mode="aspectFit" />
      <text class="auth-brand">{{ BRAND_NAME }}</text>
      <text class="auth-tagline">{{ BRAND_TAGLINE }}</text>
    </view>
    <view class="auth-card">
      <text class="auth-title">{{ title }}</text>
      <text v-if="subtitle" class="auth-subtitle">{{ subtitle }}</text>
      <slot />
      <slot name="footer" />
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
/* .auth-page: min-height 100vh, background $background
   .auth-hero: $primary-gradient, padded block, white centered text (name 700 weight, tagline white-85%)
   .auth-logo: 104rpx white rounded tile, 24rpx radius, centered above the name
   .auth-card: width calc(100% - 2 * $container-margin), margin: -112rpx auto 40rpx (overlaps hero by 56rpx), background $surface, border-radius $radius-xl, box-shadow $shadow-ambient, padding 40rpx, flex column, gap $spacing-lg */
</style>
```

Fill the style block with real CSS using only tokens (no raw hex except white/black-alpha); values above are the pinned layout decisions (−56rpx overlap, 20px margins, 24px radius).

- [ ] **Step 2: Type-check**

Run: `npm run type-check`
Expected: exits 0.

- [ ] **Step 3: Commit**

```bash
git add src/modules/auth/components/auth-shell.vue
git commit -m "feat(auth): add auth-shell component with gradient brand hero"
```

*(Visual verification of the shell happens in Task 3, where it first renders — noted so the reviewer doesn't expect a running page here.)*

---

### Task 3: Login page reskin

**Files:**
- Modify: `src/modules/auth/pages/login.vue` (template lines 92–129, style lines 131–206; script unchanged except the `errorField` display state below)

**Interfaces:**
- Consumes: `AuthShell` from Task 2 (`title`, `subtitle`, default slot).
- Produces: unchanged — login keeps exporting the same behaviors (`submitLogin`, `goToRegister`, `goToForgotPassword`, `continuePasswordReset`, `goToVerifyEmail`).

- [ ] **Step 1: Rewrite the template around `AuthShell`**

- Import `AuthShell` from `'../components/auth-shell.vue'`.
- Shell props: `title="Student Login"`, `subtitle="Welcome back — sign in to join campus activities"`.
- Inside the default slot, keep in order: pending-reset reminder block (`v-if="pendingPasswordResetStudentId"`, restyle classes to `$warning` tokens), student ID input, **new** `@nuist.edu.cn` hint (`<text class="field-hint">Your ID is your email prefix</text>`), the commented-out verification-reminder block (keep the comment exactly as-is), password input, forgot-password link, inline error, primary Sign in button, plain Create-student-account button.
- Inline error: add `const errorField = ref<'studentId' | 'password' | ''>('');` set alongside `errorMessage` in `submitLogin` — `'studentId'` for the `/^\d+$/` validation failure, `'password'` for auth/server errors. Render `<text v-if="errorMessage" class="field-error">{{ errorMessage }}</text>` immediately **below the input `errorField` names**, `$error` color, 24rpx.
- Buttons need no `custom-style` (Task 1's global rule handles the gradient).

- [ ] **Step 2: Replace the style block**

`<style scoped>` → `<style scoped lang="scss">` with the token import first. Delete `.login-page` / `.login-card` / `.login-title` (now owned by the shell). Keep and token-ify:
- `.field-hint`: `$text-hint`, 24rpx
- `.field-error`: `$error`, 24rpx
- `.forgot-password-link` + `.link-text`: `$primary`, 24rpx, no underline
- `.password-reset-reminder` / `-text`: background `rgba($warning, 0.12)`, border `1px solid rgba($warning, 0.5)`, text `$text-primary`, 24rpx, 20rpx radius
- `.verify-reminder` / `-text`: same treatment with `$info` in place of `$warning`

- [ ] **Step 3: Type-check**

Run: `npm run type-check`
Expected: exits 0.

- [ ] **Step 4: Visual + Review Focus checks**

Run `npm run dev:h5`, open `#/modules/auth/pages/login`. Assert:
- Gradient hero renders with logo, "CAMs", tagline; white card overlaps its bottom edge.
- Password field shows uview's built-in eye toggle (`passwordVisibilityToggle` defaults to `true`, `u-input/input.js:48`); clicking it flips the input type. **No code change needed — this is a verification, not an implementation.**
- Typing a non-numeric student ID and submitting shows the error **under the student ID field**; a wrong password shows the error **under the password field**.
- Pending-reset reminder (Review Focus #5): confirm the `password-reset-reminder` block is still present in the template with its `v-if`; if a pending reset exists in local state it renders inside the card, warning-tinted.
- `returnUrl` (Review Focus #4): `git diff` must show **no changes inside `submitLogin()`'s try/catch body or the `onLoad` query handling** (only `errorField` assignments added at the existing validation/catch points). Manually log in via `#/modules/auth/pages/login?returnUrl=%2Fmodules%2Fstudent%2Fpages%2Factivity-list` and confirm post-login landing on the activity list.

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/pages/login.vue
git commit -m "feat(auth): reskin login page with tokens and inline errors"
```

---

### Task 4: Register page reskin

**Files:**
- Modify: `src/modules/auth/pages/register.vue` (template lines 268–358, style lines 360–424; form rules and submit logic untouched)

**Interfaces:**
- Consumes: `AuthShell` from Task 2; uview `up-form` default `errorType` (`'message'` = inline per `u-form.vue:22`).
- Produces: unchanged script API (`submitRegister`, `goToLogin`, `goToVerifyEmail`, `continuePasswordReset`, `formData`, `rules`).

- [ ] **Step 1: Rewrite the template around `AuthShell`**

- Import `AuthShell`; props: `title="Student Registration"`, `subtitle="Create your account to join campus activities"` (**replaces** the current verification-code promise — verification redirect is disabled in code, spec §4.3).
- Keep `<up-toast ref="toastRef" />` in the page (server/success messages still use it).
- Inside the slot, keep in order: pending-reset reminder, pending-verification reminder (`v-if="hasPendingVerification"` — Review Focus #5), then the `up-form` with all six `up-form-item`s exactly as now.
- Change: remove `errorType="toast"` from `up-form` (default `'message'` renders inline per-field messages). Everything else in the form is untouched.
- Buttons: primary `Create account and continue`, plain `Back to login` — no `custom-style` needed.
- Password visibility: both password inputs already use `type="password"` → built-in eye toggle appears automatically; verify only.

- [ ] **Step 2: Replace the style block**

`<style scoped>` → `<style scoped lang="scss">` + token import. Delete `.register-page` / `.register-card` / `.register-title` / `.register-subtitle` (shell owns them). Token-ify `.verify-reminder*` and `.password-reset-reminder*` exactly as Task 3 Step 2.

- [ ] **Step 3: Type-check**

Run: `npm run type-check`
Expected: exits 0.

- [ ] **Step 4: Visual + Review Focus checks (failure mode #3 and #5)**

Run `npm run dev:h5`, open `#/modules/auth/pages/register`. Assert:
- Clicking `Create account and continue` with an **empty form** shows inline red messages under Student ID, Full Name, Department, Academic Year, Password, Confirm Password — and **no** success toast and no network request (check devtools Network tab: no `register` call fires).
- Both reminder blocks are still present in the template with their `v-if`s (Review Focus #5).
- Both password fields show the eye toggle; hero compresses naturally on this longer page.
- Fill the form completely, confirm submit still proceeds to the API exactly as before (server error toast still appears for a duplicate student ID).

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/pages/register.vue
git commit -m "feat(auth): reskin register page with tokens and inline errors"
```

---

### Task 5: forgot / reset / verify pages

**Files:**
- Modify: `src/modules/auth/pages/forgot-password.vue` (template 102–128, style 130–162)
- Modify: `src/modules/auth/pages/reset-password.vue` (template 249–315, style 317–371)
- Modify: `src/modules/auth/pages/verify-email.vue` (template 231–265, style 267–314)

**Interfaces:**
- Consumes: `AuthShell` from Task 2.
- Produces: unchanged script APIs (all countdown/session/redirect logic stays byte-identical).

- [ ] **Step 1: Wrap each page in `AuthShell`**

Per page: import `AuthShell`, move title/subtitle text into shell props (exact current strings):
- forgot: `title="Forgot Your Password?"`, `subtitle="Enter your student ID and we'll send you a code to reset your password"`
- reset: `title="Reset your password"`, `subtitle="Enter the 6-digit code sent to student ID {{ maskedStudentId }}@nuist.edu.cn"` (bind via `:subtitle`)
- verify: `title="Verify your account"`, `subtitle="Enter the 6-digit code sent to student ID {{ maskedStudentId }}@nuist.edu.cn"` (bind via `:subtitle`)

Keep `v-if="!isCheckingState"` semantics by putting the `v-if` on the slot content wrapper (the shell's hero must render even while checking — wrap the *card body content*, not the shell). Keep `<up-toast>` at page level. All status texts (blocked/countdown/expired) and buttons stay in the same order inside the slot.

- [ ] **Step 2: Replace the three style blocks**

Each `<style scoped>` → `<style scoped lang="scss">` + token import. Delete page/card/title/subtitle classes (shell owns them). Token-ify status colors identically across the two files that have them:
- `.reset-countdown` / `.verify-countdown`: `#1d4ed8` → `$primary`
- `.reset-expired` / `.verify-expired`: `#b91c1c` → `$error`
- `.reset-blocked` / `.verify-blocked`: `#9a3412` → `$warning`
- `.validation-error` (reset-password): → `$error`
Keep the 20rpx/24rpx sizes as-is (already on the 4px rhythm).

- [ ] **Step 3: Type-check**

Run: `npm run type-check`
Expected: exits 0.

- [ ] **Step 4: Visual verification**

Run `npm run dev:h5`:
- `#/modules/auth/pages/forgot-password` — hero + card render; typing a numeric ID enables the now-red gradient "Send Reset Code"; "Back to login" is a plain outlined button.
- `#/modules/auth/pages/reset-password` — navigating without a pending reset still redirects to forgot-password (logic untouched); with one, countdown renders in `$primary`, expired in `$error`.
- `#/modules/auth/pages/verify-email` — same checks; hero renders during the `checking` state (shell outside the `v-if`).
- `git diff` on all three files shows changes **only** in `<template>` presentation and `<style>` — no `<script>` lines touched.

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/pages/forgot-password.vue src/modules/auth/pages/reset-password.vue src/modules/auth/pages/verify-email.vue
git commit -m "style(auth): apply auth-shell to forgot/reset/verify pages"
```

---

### Task 6: Home page retheme

**Files:**
- Modify: `src/modules/student/pages/home.vue` (template line 207 `activeColor`, style 217–end)

**Interfaces:**
- Consumes: design tokens (Task 1 already fixed buttons globally).
- Produces: unchanged (home keeps the tabbar, profile card, competition card, add modal).

- [ ] **Step 1: Convert the style block to tokens**

`<style scoped>` → `<style scoped lang="scss">` + `@import '@/styles/design-tokens.scss';`. Replace:
- `.student-home` background `linear-gradient(180deg, #f6fbff, #eef3f8)` → `$background`
- all `rgba(15, 23, 42, …)` shadows → `$shadow-ambient`
- text colors `#0f172a` → `$text-primary`, `#475569`/`#64748b` → `$text-secondary`
- `background: #f8fafc` → `$surface-container-low`
- radii `20rpx`/`24rpx` → `$radius-lg`/`$radius-xl` equivalents (48rpx/24px scale as written in rpx: 20rpx stays 20rpx where already consistent — only normalize card radii to the 24rpx card standard from `DESIGN.md` "Large Components")

- [ ] **Step 2: Fix the tabbar**

In the template, `activeColor="#1d4ed8"` → `activeColor="#E63946"` (template attributes cannot read scss tokens; the hex must match `$primary` exactly).

- [ ] **Step 3: Type-check**

Run: `npm run type-check`
Expected: exits 0.

- [ ] **Step 4: Visual verification**

Run `npm run dev:h5`, open `#/modules/student/pages/home`. Assert: page background is `#F5F5F5` (flat, no blue tint), tabbar active icon/text is `#E63946` not `#1d4ed8`, cards white with ambient shadow, competition "Add" button gradient (via Task 1 rule).

- [ ] **Step 5: Commit**

```bash
git add src/modules/student/pages/home.vue
git commit -m "style(student): retheme home page to design tokens, fix tabbar color"
```

---

### Task 7: Gradient cleanup + final verification

**Files:**
- Modify: `src/modules/student/pages/activity-registrations.vue` (lines 36, 389, 424, 594, 714)

**Interfaces:**
- Consumes: Task 1's global `.u-button--primary` gradient rule.
- Produces: same rendered buttons, minus local duplication.

- [ ] **Step 1: Remove the redundant `themeGradient` copies**

- Delete `const themeGradient = 'linear-gradient(135deg, #E63946, #FF8C42)';` (line 36 is `90deg` — either way it duplicates the global rule).
- `:custom-style="{ background: themeGradient, border: 'none' }"` (lines 389, 424, 594): remove the whole `:custom-style` binding where background and `border: 'none'` are its only keys.
- Line 714: keep the binding but drop `background: themeGradient` — retain `height`, `borderRadius`, `border: 'none'`.

- [ ] **Step 2: Type-check**

Run: `npm run type-check`
Expected: exits 0 (confirms no dangling `themeGradient` references).

- [ ] **Step 3: Final build**

Run: `npm run build:h5`
Expected: completes with no errors.

- [ ] **Step 4: Full visual pass (spec §6)**

Run `npm run dev:h5` and walk: login → register → forgot-password → reset-password (via pending state) → verify-email (via pending state) → home → activities → activity detail → activity registrations. Check against `DESIGN.md`: 20px side margins, 24px card radii, red→orange gradient primary buttons everywhere (including previously-blue `up-button type="primary"` on untouched pages), no `#3c9cff`/`#1d4ed8` blues remain on primary UI, Plus Jakarta Sans hierarchy intact.

- [ ] **Step 5: Commit**

```bash
git add src/modules/student/pages/activity-registrations.vue
git commit -m "refactor: drop hardcoded theme gradients covered by global theme"
```
