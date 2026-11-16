# Design System Consolidation

## Background

The app currently has two style entry points that every Vue file must know about:

- `src/styles/design-tokens.scss` — SCSS variables for colours, font sizes, spacing, radii, shadows
- `src/modules/writing/styles/social-writing.scss` — a shared base layout class (`.page`) plus a few base element rules, used only by the 9 writing-module pages

This creates two problems:

1. **Two imports, not one.** A developer adding a new page has to know which file(s) to import and which to skip. Writing pages import `social-writing.scss`; every other page imports `design-tokens.scss`; nothing imports both. That inconsistency grows over time.
2. **`social-writing.scss` is misnamed and misscoped.** Its `.page` base layout is not writing-specific — any page in the app could benefit from it. Having it live inside the writing module makes it invisible to developers working in other modules.

The goal of this task is to collapse everything into a single entry point that any Vue file can import to get the full design system: tokens, mixins, and base layout helpers.

---

## Target file structure

```
src/styles/
  design-tokens.scss   ← unchanged — all SCSS variables (colours, sizes, spacing, etc.)
  mixins.scss          ← NEW — reusable SCSS mixins (page-scaffold, card-surface, etc.)
  index.scss           ← NEW — single entry point; @forward's tokens and mixins
```

`src/modules/writing/styles/social-writing.scss` is **deleted**.

---

## Step 1 — Create `src/styles/mixins.scss`

Create this file from scratch. It must `@use` the tokens file at the top (using the `@use` rule, not `@import`), then define the mixins below.

The first mixin, `page-scaffold`, replaces the `.page` class that currently lives in `social-writing.scss`. Its current definition (after the rpx conversion already committed) is:

```scss
// social-writing.scss — current .page rule
.page {
  box-sizing: border-box;
  width: 100%;
  min-height: 100vh;
  max-width: $app-content-max-width;
  margin: 0 auto;
  padding: $spacing-sm $container-margin;
  background: #F5F5F5;
  color: $text-primary;
  font-family: $font-family;
}
```

Turn this into a mixin so a page can include it on any class name it chooses:

```scss
// src/styles/mixins.scss
@use 'design-tokens' as *;

/// Applies the standard full-page scaffold: full width, capped at
/// $app-content-max-width, standard side padding, app background and font.
/// Use on the root element of any page.
///
/// Usage:
///   .my-page { @include page-scaffold; }
@mixin page-scaffold {
  box-sizing: border-box;
  width: 100%;
  min-height: 100vh;
  max-width: $app-content-max-width;
  margin: 0 auto;
  padding: $spacing-sm $container-margin;
  background: $background;
  color: $text-primary;
  font-family: $font-family;
}
```

Add any other mixins here as the design system grows (e.g. `card-surface`, `gradient-button`). Do not put mixins in `design-tokens.scss` — that file is variables only.

---

## Step 2 — Create `src/styles/index.scss`

This file has no rules of its own. It just re-exports everything so a consumer gets it all in one import.

```scss
// src/styles/index.scss
// Single entry point for the Campusly design system.
// Import this file in every Vue component style block instead of importing
// design-tokens.scss or social-writing.scss directly.

@forward 'design-tokens';
@forward 'mixins';
```

> **Note on `@forward` vs `@import`:** `@forward` is the modern Sass way to re-export. It works correctly with `@use` in the files that consume `index.scss`. Do not use `@import` here — it is deprecated in Dart Sass.

---

## Step 3 — Update every Vue file that imports `design-tokens.scss`

There are 32 Vue/SCSS files currently importing `design-tokens.scss` directly. Change every one of them from:

```scss
@import '@/styles/design-tokens.scss';
```

to:

```scss
@import '@/styles/index.scss';
```

The full list of files to update:

**App shell**
- `src/App.vue`

**Auth module**
- `src/modules/auth/components/auth-shell.vue`
- `src/modules/auth/pages/login.vue`
- `src/modules/auth/pages/register.vue`
- `src/modules/auth/pages/forgot-password.vue`
- `src/modules/auth/pages/reset-password.vue`
- `src/modules/auth/pages/verify-email.vue`

**Student module**
- `src/modules/student/pages/activity-list.vue`
- `src/modules/student/pages/activity-browse.vue`
- `src/modules/student/pages/activity-detail.vue`
- `src/modules/student/pages/activity-participants.vue`
- `src/modules/student/pages/attendance-confirmation.vue`
- `src/modules/student/pages/attendance-entry.vue`
- `src/modules/student/pages/home.vue`
- `src/modules/student/pages/progress-detail.vue`
- `src/modules/student/components/activity-strip.vue`
- `src/modules/student/components/application-form-modal.vue`

**President module**
- `src/modules/president/pages/president-activity-list.vue`
- `src/modules/president/pages/president-activity-detail.vue`
- `src/modules/president/pages/president-block-create.vue`
- `src/modules/president/pages/president-blocks.vue`
- `src/modules/president/pages/president-registrations.vue`
- `src/modules/president/pages/president-roster.vue`
- `src/modules/president/pages/president-session-detail.vue`
- `src/modules/president/pages/president-session-stats.vue`
- `src/modules/president/pages/president-student-lookup.vue`
- `src/modules/president/pages/create-activity.vue`
- `src/modules/president/components/president-volunteer-manager.vue`

**Writing module**
- `src/modules/writing/components/post-card.vue`

**Shared module**
- `src/modules/shared/pages/activity-registrations.vue`

**Volunteer module**
- `src/modules/volunteer/pages/volunteer-shift.vue`

This is a purely mechanical find-and-replace. No styles change — only the import path changes.

---

## Step 4 — Update every Vue file that imports `social-writing.scss`

There are 9 writing-module pages that currently import `social-writing.scss`. Each needs two changes:

1. Replace the import with `@import '@/styles/index.scss';`
2. Where the page relies on the `.page` class from `social-writing.scss`, add `@include page-scaffold;` to its own root element class instead.

The 9 files and what each currently gets from `social-writing.scss`:

| File | Uses `.page` class? | Has own additional styles? |
|---|---|---|
| `feed.vue` | Yes (root `.page`) | Yes |
| `profile.vue` | Yes (root `.page`) | Yes |
| `collection-detail.vue` | Yes (root `.page`) | No |
| `activity-reflections.vue` | Yes (root `.page`) | No |
| `my-collections.vue` | Yes (root `.page`) | Yes |
| `collection-editor.vue` | Yes (root `.page`) | Yes |
| `editor.vue` | No (uses own `.composer-page`) | Yes |
| `my-writing.vue` | Yes (root `.page`) | Yes |
| `post-detail.vue` | Yes (root `.page`) | Yes |

**For each file that uses `.page`**, the pattern is:

```scss
// Before
@import '../styles/social-writing.scss';
// (relies on .page class defined in that file)

// After
@import '@/styles/index.scss';
.page { @include page-scaffold; }
```

**For `editor.vue`** (which does not use `.page` — it has its own `.composer-page`):

```scss
// Before
@import '../styles/social-writing.scss';
.composer-page { max-width: 760px; min-height: 100dvh; ... }

// After
@import '@/styles/index.scss';
.composer-page { @include page-scaffold; min-height: 100dvh; /* override specific props as needed */ }
```

Also note: several of these files still have hardcoded `px` font sizes in their own inline styles (e.g. `font-size: 13px`, `font-size: 14px`). While you are in each file, replace those with the appropriate token:

| Hardcoded value | Token to use |
|---|---|
| `11px` | `$label-sm-size` |
| `12px` | `$label-bold-size` |
| `13px` | `$label-bold-size` |
| `14px` | `$body-md-size` |
| `15px` | `$body-lg-size` |
| `16px` | `$body-lg-size` |
| `18px` | `$h3-size` |
| `20px` | `$h2-size` |
| `24px` | `$h1-size` |

This is a secondary cleanup but should be done in the same pass so we don't leave behind any raw `px` font sizes.

---

## Step 5 — Delete `social-writing.scss`

Once all 9 files are updated and the build passes, delete:

```
src/modules/writing/styles/social-writing.scss
```

---

## Step 6 — Verify

Run `npm run build:h5` and confirm it completes with no errors. The build is the source of truth — SCSS compilation errors surface there.

There are no runtime behaviour changes expected. This is a pure style-infrastructure refactor.

---

## Rule going forward

> Every Vue file that needs design system styles imports **`@/styles/index.scss`** and nothing else.  
> `design-tokens.scss` and `mixins.scss` are never imported directly — only `index.scss` is.  
> No raw `px` font sizes. Use a token.

---

## File change summary

| Action | File |
|---|---|
| Create | `src/styles/mixins.scss` |
| Create | `src/styles/index.scss` |
| Edit (import path only) | 32 files — see Step 3 list |
| Edit (import + inline px cleanup) | 9 files — see Step 4 list |
| Delete | `src/modules/writing/styles/social-writing.scss` |
