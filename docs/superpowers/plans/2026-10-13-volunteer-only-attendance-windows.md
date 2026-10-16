# Volunteer-Only Attendance Windows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove every static-QR path from the president module, always create attendance windows as `VOLUNTEER`, and make both "Show QR" buttons open the existing `volunteer-shift.vue` page.

**Architecture:** Deletion-first change across two president pages plus one type narrowing. No new components, no new endpoints: "Show QR" reuses `APP_ROUTES.VOLUNTEER_SHIFT` with the same `?sessionId=N` query the student home page already uses, so the rotating-HMAC QR, window selection, drift guard and scan feed all come from the untouched `volunteer-shift.vue`. The backend already auto-assigns the creating president as a volunteer, so session creation needs no change.

**Tech Stack:** uni-app (Vue 3 `<script setup>`, TypeScript), uview-plus, `vue-tsc` type-check. No test framework in this repo (deferred by prior repo decision) — verification is `npm run type-check` plus grep assertions and a manual browser pass.

**Spec:** `docs/superpowers/specs/2026-10-13-volunteer-only-attendance-windows-design.md`

## Global Constraints

- Every window creation payload sends `attendance_mode: 'VOLUNTEER'` — the literal string, never `'STATIC_QR'`.
- "Show QR" button label stays exactly `Show QR`; its action becomes navigation to `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}`.
- No `UQRCode`, `qr_token`, `buildStandardAttendanceLink`, or QR overlay may remain under `src/modules/president/`.
- `src/modules/volunteer/pages/volunteer-shift.vue` is read-only for this work — do not modify it.
- `AttendanceWindow.attendance_mode` stays `string | undefined` (legacy backend rows); only `CreateAttendanceWindowPayload.attendance_mode` narrows to `'VOLUNTEER'`.
- Keep `.duration-field` and `.field-label` styles in `president-activity-list.vue` (Duration input still uses them); delete only the mode/QR styles.
- `npm run type-check` must pass after every task.

## Review Focus

These are the conditions the spec implies but no automated test covers; each has a check in the task that owns the code.

1. **Type-check passes after narrowing `attendance_mode`** — if any `'STATIC_QR'` literal survives in Task 3, `vue-tsc` fails. Checked in Task 3 Step 2 and again in Task 4 Step 1.
2. **Navigation carries the right session id** — president-activity-list must navigate with `prioritySession.value.id`, session-detail with its `sessionId` local; a wrong id makes `startVolunteerShift` 404. Checked by the grep assertions in Tasks 1 and 2 Step 3 and by manual check Task 4 Step 4.
3. **`prioritySession` can be null** — `showShiftQr()` must early-return instead of building `sessionId=null`. Checked in Task 2 Step 2 (type-check + reading the guard) and manual Task 4 Step 4.
4. **Dead imports after deletion** — removing `renderQr` while leaving its imports (or vice versa) fails type-check with unused/missing symbols. Checked by `npm run type-check` in every task.
5. **Stray static-QR markup/styles** — leftover `.mode-option` / `.qr-grid` rules or template blocks would render or bloat silently. Checked by the grep assertions in Task 4 Step 2.

---

### Task 1: `president-session-detail.vue` — drop static QR, navigate to shift page

**Files:**
- Modify: `src/modules/president/pages/president-session-detail.vue` (script lines 4, 14-31, 57-90; template lines 178-215; style lines 225, 230-238)

**Interfaces:**
- Consumes: `APP_ROUTES.VOLUNTEER_SHIFT` and `toPageUrl()` — already imported at line 18 of this file.
- Produces: `function goShift(): void` (page-local) bound to the "Show QR" button; the page still exports nothing new.

- [ ] **Step 1: Delete the static-QR script code**

Remove from `<script setup>`: the `UQRCode` import (line 4), the `buildStandardAttendanceLink` / `resolveQrBaseUrl` import block (lines 14-17), `QR_SIZE` (line 25), the `qrModules` / `qrUrl` / `enlarged` refs (lines 29-31), and both functions `publicBaseUrl()` (lines 57-63) and `renderQr(window: AttendanceWindow)` (lines 65-80).

- [ ] **Step 2: Add `goShift()` and rewire the button + window payload**

Add after `goStats()`:

```ts
function goShift() {
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}` });
}
```

In the template change `<up-button size="small" :plain="true" @click="renderQr(windowItem)">Show QR</up-button>` to `@click="goShift"` (label unchanged). In `addWindow()` change `attendance_mode: 'STATIC_QR'` to `attendance_mode: 'VOLUNTEER'`.

- [ ] **Step 3: Delete the QR template blocks and styles**

Remove the `.qr-card` preview block (template lines 187-199) and the `.qr-overlay` fullscreen block (lines 201-215). In styles: drop `qr-card` from the `.card, .qr-card` selector so it reads `.card { ... }`, delete `.qr-card`, `.qr-grid`, `.qr-row`, `.qr-cell`, `.qr-cell-dark`, `.qr-overlay`, `.qr-overlay-card`, `.qr-grid-large .qr-row`, `.qr-grid-large .qr-cell`.

- [ ] **Step 4: Verify**

Run: `npm run type-check`
Expected: PASS (no unused `UQRCode` import, no `renderQr` reference).

Run: `grep -nE "UQRCode|qr_token|renderQr|qrModules|buildStandardAttendanceLink|STATIC_QR" src/modules/president/pages/president-session-detail.vue`
Expected: no output.

Run: `grep -n "goShift\|VOLUNTEER_SHIFT" src/modules/president/pages/president-session-detail.vue`
Expected: both the `goShift` definition and the `@click="goShift"` binding present.

- [ ] **Step 5: Commit**

```bash
git add src/modules/president/pages/president-session-detail.vue
git commit -m "feat(president): session windows are volunteer-only, Show QR opens shift page"
```

---

### Task 2: `president-activity-list.vue` — remove mode toggle and QR overlay, navigate to shift page

**Files:**
- Modify: `src/modules/president/pages/president-activity-list.vue` (script lines 4, 7, 24, 26-28, 111-132, 167; template lines 274, 277, 297-303; styles for `.mode-field`/`.mode-options`/`.mode-option`/`.qr-*`)

**Interfaces:**
- Consumes: `APP_ROUTES.VOLUNTEER_SHIFT`, `toPageUrl()` — already imported at line 10.
- Produces: `function showShiftQr(): void` (page-local); `createPriorityWindow()` payload with `attendance_mode: 'VOLUNTEER'`.

- [ ] **Step 1: Delete the static-QR script code**

Remove: the `UQRCode` import (line 4), the `buildStandardAttendanceLink` / `resolveQrBaseUrl` import (line 7), refs `attendanceMode` (line 24), `qrModules` (26), `qrUrl` (27), `qrVisible` (28), and functions `publicBaseUrl()` (111-114) and `renderQr(windowItem)` (116-132).

- [ ] **Step 2: Add `showShiftQr()` and rewire button + payload**

Add near `openPrioritySession()`:

```ts
function showShiftQr() {
  if (!prioritySession.value) return;
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${prioritySession.value.id}` });
}
```

In the window-actions row (line 274) replace `@click="renderQr(displayedPriorityWindow)"` with `@click="showShiftQr"`; keep `size="small" :plain="true" :disabled="attendanceBusy"` and the `Show QR` label. In `createPriorityWindow()` replace `attendance_mode: attendanceMode.value` with `attendance_mode: 'VOLUNTEER'`.

- [ ] **Step 3: Delete the mode toggle and QR overlay markup**

In the `.window-form` template (line 277) delete the whole `<view class="mode-field">…</view>` subtree (Mode label + `.mode-options` with both `.mode-option` views) so the form is Duration + the create button. Delete the `.qr-overlay` block at template lines 297-303.

- [ ] **Step 4: Delete the mode/QR styles**

From `<style scoped>` remove `.mode-field`, `.mode-options`, `.mode-option`, `.mode-option.selected`, `.qr-overlay`, `.qr-overlay-card`, `.qr-grid`, `.qr-grid-large .qr-row`, `.qr-grid-large .qr-cell`, `.qr-row`, `.qr-cell`, `.qr-cell-dark`, `.qr-url`. Keep `.duration-field` and `.field-label`.

- [ ] **Step 5: Verify**

Run: `npm run type-check`
Expected: PASS.

Run: `grep -nE "UQRCode|qr_token|renderQr|qrModules|qrVisible|attendanceMode|STATIC_QR|mode-option" src/modules/president/pages/president-activity-list.vue`
Expected: no output.

Run: `grep -n "showShiftQr" src/modules/president/pages/president-activity-list.vue`
Expected: definition plus the `@click="showShiftQr"` binding, and the `prioritySession.value` null guard inside the definition.

- [ ] **Step 6: Commit**

```bash
git add src/modules/president/pages/president-activity-list.vue
git commit -m "feat(president): dashboard windows are volunteer-only, drop mode toggle and static QR"
```

---

### Task 3: Narrow the payload type and delete the dead static-link helper

**Files:**
- Modify: `src/app/data/models/president.models.ts:63` (`CreateAttendanceWindowPayload`)
- Modify: `src/app/core/utils/attendance-links.ts:53` (`buildStandardAttendanceLink`)

**Interfaces:**
- Consumes: nothing — depends on Tasks 1-2 having removed every `'STATIC_QR'` literal and every `buildStandardAttendanceLink` caller.
- Produces: `CreateAttendanceWindowPayload.attendance_mode: 'VOLUNTEER'` (literal-only union); `attendance-links.ts` exports only `VOLUNTEER_ATTENDANCE_PATH`, `resolveQrBaseUrl`, `buildVolunteerAttendanceLink`.

- [ ] **Step 1: Narrow the type**

In `president.models.ts` change

```ts
attendance_mode: 'STATIC_QR' | 'VOLUNTEER';
```

to

```ts
attendance_mode: 'VOLUNTEER';
```

Leave `AttendanceWindow.attendance_mode?: string` (line 62) untouched.

- [ ] **Step 2: Delete `buildStandardAttendanceLink`**

Remove the whole exported function `buildStandardAttendanceLink(baseUrl: string, token: string): string` from `attendance-links.ts` (line 53 onward, including its doc comment). Do not touch `resolveQrBaseUrl` or `buildVolunteerAttendanceLink`.

- [ ] **Step 3: Verify**

Run: `npm run type-check`
Expected: PASS — this is the step that proves no `'STATIC_QR'` literal survives anywhere (`vue-tsc` errors on an assignment to the narrowed union) and no caller of `buildStandardAttendanceLink` remains.

Run: `grep -rn "STATIC_QR\|buildStandardAttendanceLink" src/`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add src/app/data/models/president.models.ts src/app/core/utils/attendance-links.ts
git commit -m "refactor: attendance windows can only be VOLUNTEER, drop static link helper"
```

---

### Task 4: Whole-repo verification and manual pass

**Files:**
- None modified. Verification only.

**Interfaces:**
- Consumes: Tasks 1-3 outputs.

- [ ] **Step 1: Type-check the repo**

Run: `npm run type-check`
Expected: PASS, no errors.

- [ ] **Step 2: Static-QR sweep**

Run: `grep -rn "STATIC_QR\|qr_token\|buildStandardAttendanceLink\|renderQr\|attendanceMode" src/modules/president/`
Expected: no output. (`AttendanceWindow.qr_token` stays declared in `president.models.ts:62` — the backend still returns it; only page usage had to go, which this grep proves.)

Run: `grep -rn "UQRCode" src/modules/`
Expected: matches only in `src/modules/volunteer/pages/volunteer-shift.vue`.

Run: `grep -rn "VOLUNTEER'" src/modules/president/`
Expected: `attendance_mode: 'VOLUNTEER'` in both `president-session-detail.vue` and `president-activity-list.vue`.

- [ ] **Step 3: Manual pass on the dev server**

Run: `npm run dev:h5`

Checklist, in the browser:
1. President dashboard → attendance panel with no window → only a Duration field (no Mode options) → create sends `attendance_mode: "VOLUNTEER"` (confirm in devtools Network).
2. Session detail → Add window → payload shows `"attendance_mode": "VOLUNTEER"`.
3. Dashboard "Show QR" → lands on `…/volunteer-shift?sessionId=<priority session id>`; session detail "Show QR" → same with that session's id.
4. Shift page: start shift → QR renders and rotates ~every 5s → tap enlarges → back button returns to the president page.
5. Old session created before this change: if `startVolunteerShift` rejects, the shift page shows its error phase with a message (expected degradation, no crash).

- [ ] **Step 4: Commit any fixes found during the manual pass**

```bash
git add -u
git commit -m "fix(president): adjustments from manual verification pass"
```

Only if Step 3 surfaced something; otherwise this step is a no-op and the branch is done.
