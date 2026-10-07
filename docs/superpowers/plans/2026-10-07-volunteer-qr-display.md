# Volunteer QR Display Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the Flutter volunteer-device rotating-QR feature to the uni-app (H5 in WeChat webview) with improved UX.

**Architecture:** Local HMAC-SHA256 token generation (5s rotation, ~10s validity, offline-capable) + `uqrcode` canvas display + 1s countdown / 3s feed-poll timers + profile entry via `GET /me/volunteer-window`. No backend changes; student scan flow untouched.

**Tech Stack:** uni-app Vue 3 + TypeScript, `uqrcode` (H5 canvas QR), vendored pure-TS SHA-256 (zero new crypto deps), existing `request()` HTTP client, `design-tokens.scss`.

**Spec:** `docs/superpowers/specs/2026-10-07-volunteer-qr-display-design.md`

## Global Constraints

- Platform is H5 inside the WeChat webview ONLY — no MiniProgram or App-Plus APIs.
- Token protocol is byte-exact with Flutter: `interval = floor(nowSec / 5)`, `payload = "{studentId}:{windowId}:{interval}"`, `token = hex(HMAC-SHA256(secretKey, payload))[0:16]`; QR `v` field is the volunteer's `student_id`, NEVER `assignment_id`.
- `secretKey` lives only in a component `ref` — never `localStorage`, never logged.
- Rotation every 5s; each QR valid ~10s (backend accepts current + 1 previous interval).
- All styling via `src/styles/design-tokens.scss`; no hardcoded gradients/colors.
- `npm run type-check` (`vue-tsc --noEmit`) passes after every task commit.
- New route registered in BOTH `src/app/routes/app-routes.ts` and `src/pages.json`, added to `PROTECTED_ROUTES`.

## Review Focus

- Stale QR after webview hidden (H5 throttles intervals) shows an expired code as current — recompute countdown/token from wall-clock on every tick and on `visibilitychange` return, verified by hiding the page across a rotation boundary and confirming the QR refreshes on return.
- `assignment_id` used in place of `student_id` in the QR `v` field or HMAC input — every QR rejected by backend; pinned by parity vectors that use distinct `studentId`/`assignmentId` values.
- QR link 404s because the hash-route format is wrong — pinned by opening a generated QR URL in the built H5 app and landing on `attendance-entry` with parsed params.
- Secret leaks via log, storage, or committed fixture — pinned by grep checks for `secret` in non-source files and review of every `console` call in new code.
- Scan-feed `since` cursor reset duplicates entries or skips check-ins — pinned by polling twice with overlapping windows and asserting dedupe plus total-count consistency.

---

### Task 1: HMAC token generator + parity proof

**Files:**
- Create: `src/app/core/crypto/hmac.ts`
- Create (throwaway, deleted in Task 7): `scripts/verify-volunteer-hmac.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces (used by Tasks 2–4): `hmacSha256Hex(key: string, message: string) => Promise<string>` (WebCrypto fast-path, pure-JS fallback); `volunteerToken(secretKey: string, studentId: number, windowId: number, interval: number) => Promise<string>` (first 16 hex chars); `currentInterval(nowSec?: number) => number` (`Math.floor(nowSec / 5)`); `ROTATION_INTERVAL_SECONDS = 5`.

- [ ] **Step 1: Write the parity script first.** Create `scripts/verify-volunteer-hmac.mjs` as a standalone Node script implementing reference HMAC-SHA256 via `node:crypto` and printing `token` for three fixed vectors, e.g. `("test-secret", studentId=101, windowId=456, interval=100000)` plus an interval-boundary pair (`interval=N` and `interval=N+1` must differ; same inputs twice must match) plus an id-sensitivity pair (`studentId=101` vs `studentId=999` with all else equal must differ — documents that the HMAC input is the student_id, never the assignment_id). Run: `node scripts/verify-volunteer-hmac.mjs`. Expected: prints four 16-hex tokens (this is the oracle, it passes by construction).
- [ ] **Step 2: Implement `src/app/core/crypto/hmac.ts`.** Exact exports from Interfaces above. Pure-JS SHA-256 fallback vendored in-file (~2KB, no deps); `crypto.subtle` used only when `globalThis.crypto?.subtle` exists. No `console.log` of key material.
- [ ] **Step 3: Prove parity.** Extend the script (or a second script block) to import the TS module via `npx tsx` — if `tsx` is unavailable, copy the pure-JS fallback path into the script — and assert identical output for all four vectors. Run and expect PASS. Any mismatch is a stop-and-fix: check UTF-8 encoding, `studentId:windowId:interval` join order, hex truncation.
- [ ] **Step 4: Type-check.** Run: `npm run type-check`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add src/app/core/crypto/hmac.ts scripts/verify-volunteer-hmac.mjs && git commit -m "feat(volunteer): add HMAC token generator with parity vectors"` (script deleted in Task 7).

### Task 2: Volunteer models + mappers

**Files:**
- Create: `src/app/data/models/volunteer.models.ts`

**Interfaces:**
- Consumes: nothing (pure types + mappers in the style of `activity.models.ts`).
- Produces (used by Tasks 3–6): `VolunteerShiftInfo` (with `assignmentId`, `studentId`, `secretKey`, `sessionId`, `sessionNumber`, `activityTitle`, `activeWindows: ActiveWindow[]`, `serverTime: string | null`), `ActiveWindow` (`id`, `windowNumber`, `opensAt`, `closesAt`, `isOpen()`, `isUpcoming()`, `isExpired()`, `shouldDisplay(all)`), `VolunteerQRPayload` (`toQRUrl(baseUrl)`, `toMarkBody()`), `VolunteerScan`, `VolunteerHomeWindowResponse` (`status: 'ready'|'upcoming'|'none'`, `isReady/isUpcoming/hasActiveWindow` getters), `ClockDriftInfo` + `detectClockDrift(serverTime, localTimeAtSync, now)`, and `map*` functions for each API payload.

- [ ] **Step 1: Implement the models file** with exact interfaces above, UTC-based time comparisons (`Date.now()` vs ISO strings), `shouldDisplay` ported from Flutter (active → true; expired → false; only earliest upcoming → true).
- [ ] **Step 2: Self-test via throwaway script.** Node one-liner (or temp script) constructing three windows (open / upcoming-earlier / upcoming-later) asserting only open + earliest-upcoming display, plus a `detectClockDrift` case at 5s (null) and 30s (drift). Expected: all assertions pass. Delete the temp script after.
- [ ] **Step 3: Type-check.** Run: `npm run type-check`. Expected: PASS.
- [ ] **Step 4: Commit.** `git add src/app/data/models/volunteer.models.ts && git commit -m "feat(volunteer): add volunteer models and mappers"`

### Task 3: API client + endpoints + attendance-link builder

**Files:**
- Modify: `src/app/core/constants/api.constants.ts` (add `VOLUNTEER_ENDPOINTS`)
- Create: `src/app/data/api/volunteer.api.ts`
- Create: `src/app/core/utils/attendance-links.ts`

**Interfaces:**
- Consumes: Task 2 models; existing `request()` from `@/app/data/api/http.client` (same call shape as `activities.api.ts`: `request<unknown>({ url, method, data })`).
- Produces (used by Tasks 4–6): `startShift(sessionId: number) => Promise<VolunteerShiftInfo>`; `endShift(sessionId: number) => Promise<ShiftEndResponse>` (`{ message, durationMinutes, totalScans }`); `getRecentScans(sessionId: number, windowId: number, since?: string) => Promise<VolunteerScansResponse>` (`{ scans, totalCount, serverTime }`); `getMyVolunteerWindow() => Promise<VolunteerHomeWindowResponse>`; `buildVolunteerAttendanceLink(baseUrl: string, windowId: number, volunteerId: number, token: string) => string` (`?t=v&w&v&k` onto the `attendance-entry` hash route); `resolveQrBaseUrl() => string` (`VITE_ATTENDANCE_PUBLIC_BASE_URL` override → `window.location.origin` fallback).

- [ ] **Step 1: Add `VOLUNTEER_ENDPOINTS`** with `START_SHIFT = (id) => \`/sessions/${id}/volunteer/start\``, `END_SHIFT`, `SCANS = (id) => \`/sessions/${id}/volunteer/scans\``, `MY_WINDOW = '/me/volunteer-window'`.
- [ ] **Step 2: Implement `volunteer.api.ts`** mapping responses through Task 2 mappers; `getRecentScans` appends `?window_id=${windowId}` plus `&since=${encodeURIComponent(since)}` when provided. `getMyVolunteerWindow` lets errors propagate (caller hides them).
- [ ] **Step 3: Implement `attendance-links.ts`.** Confirm the exact H5 hash prefix against a local `npm run dev:h5` URL before coding (e.g. `/#/modules/student/pages/attendance-entry`); encode `t=v&w&v&k` via `URLSearchParams`.
- [ ] **Step 4: Verify link parsing round-trip.** Build a link with known values, feed its query string through the same parsing logic as `attendance-confirmation.vue:196` (`t/w/v/k`), assert `window_id`, `volunteer_id`, `token` recover exactly. Throwaway check, then delete.
- [ ] **Step 5: Type-check.** Run: `npm run type-check`. Expected: PASS.
- [ ] **Step 6: Commit.** `git add <the three files> && git commit -m "feat(volunteer): add volunteer API client and attendance link builder"`

### Task 4: Volunteer-shift page — pre-shift + rotating QR

**Files:**
- Create: `src/modules/volunteer/pages/volunteer-shift.vue`
- Modify: `src/app/routes/app-routes.ts` (add `VOLUNTEER_SHIFT`, add to `PROTECTED_ROUTES`)
- Modify: `src/pages.json` (add page entry)
- Modify: `package.json` (+ `uqrcode` dep via `npm install uqrcode`)

**Interfaces:**
- Consumes: Tasks 1–3 (`startShift`, `volunteerToken`, `currentInterval`, `buildVolunteerAttendanceLink`, `resolveQrBaseUrl`, models).
- Produces (used by Task 5): working shift page with `sessionId` query param, started-shift state (`secretKey`/`studentId` refs, selected window, `currentQrUrl`, `secondsLeft`), 1s rotation loop. Task 5 adds feed/end/banners to this page.

- [ ] **Step 1: Install + register.** `npm install uqrcode`; add route + `pages.json` entry; stub page rendering the pre-shift card (welcome, 3 instruction rows with corrected "rotates every 5 seconds, valid ~10 seconds" copy, `Start Shift` button) in design tokens. Run `npm run type-check` + `npm run dev:h5`, open the page directly — expect pre-shift card, no console errors.
- [ ] **Step 2: Wire `startShift`.** On tap: loading state → `startShift(sessionId)` → store secret/studentId/serverTime in refs → compute displayable window via `shouldDisplay` → initial `volunteerToken` + `qrUrl` → start 1s interval. Error states inline with retry (`ALREADY_ON_SHIFT`/403 → takeover/not-assigned copy per spec §5). Verify manually against dev backend if reachable; otherwise verify loading/error paths with a temporarily wrong sessionId (expect clean error card, then revert).
- [ ] **Step 3: Wire rotation.** Each 1s tick recomputes from wall-clock (`currentInterval(Date.now()/1000)`); regenerates QR + resets 5s countdown ring only on interval roll; runs window auto-switch check on roll. Render QR with `uqrcode` canvas at ≥240px on white card + tap-to-enlarge fullscreen variant. Verify: countdown cycles 5→1, QR data changes every 5s, throttling case (hide tab across a boundary → QR refreshes on return).
- [ ] **Step 4: Type-check.** Run: `npm run type-check`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add <page, routes, pages.json, package.json, package-lock.json> && git commit -m "feat(volunteer): add volunteer-shift page with rotating QR"`

### Task 5: Scan feed + shift lifecycle + banners

**Files:**
- Modify: `src/modules/volunteer/pages/volunteer-shift.vue`

**Interfaces:**
- Consumes: Task 4 page state + Task 3 `getRecentScans`, `endShift`; Task 2 `detectClockDrift`.
- Produces (used by Task 6): complete shift screen — feed, end-to-end lifecycle, banners. No new exports except page-internal logic.

- [ ] **Step 1: Feed polling.** 3s interval active only when shift active + online + page visible; `since` cursor from newest `scannedAt`; dedupe by `student+time`; header count animates; `uni.vibrateShort()` on new arrivals; pull-to-refresh forces fetch; empty state ("No check-ins yet"); upcoming-window state (countdown card, QR hidden); all-closed state + End CTA.
- [ ] **Step 2: End shift.** Confirm modal with live checked-in count → `endShift` → stop timers → clear secret refs + QR → summary modal (duration, total scans) → back. Unmount with active shift attempts best-effort `endShift`. Poll failures stay silent.
- [ ] **Step 3: Banners.** Offline banner ("QR still works, feed paused") via `uni.onNetworkStatusChange`; drift banner via `detectClockDrift` (>10s amber with fix steps, >60s red); QR render skeleton + `uqrcode` error tile with retry. `wakeLock` request with silent fallback + "max brightness" hint near QR.
- [ ] **Step 4: Manual pass.** Against dev backend: full shift (start → 2+ rotations → 1+ student scan visible in feed → offline toggle → end → summary). `npm run type-check` PASS.
- [ ] **Step 5: Commit.** `git add src/modules/volunteer/pages/volunteer-shift.vue && git commit -m "feat(volunteer): add scan feed, shift lifecycle and status banners"`

### Task 6: Profile entry card wiring

**Files:**
- Modify: `src/modules/student/pages/home.vue`

**Interfaces:**
- Consumes: Task 3 `getMyVolunteerWindow`; Task 4 route (`APP_ROUTES.VOLUNTEER_SHIFT`).
- Produces: volunteer card on profile; nothing downstream.

- [ ] **Step 1: Wire entry.** On page load/show, fire `getMyVolunteerWindow()` in background (no blocking loader); `ready`/`upcoming` → card ("Volunteer Mode — {activityTitle} · Session {n} · Active now / Opens in Xm → Open QR") navigating to `VOLUNTEER_SHIFT?sessionId=`; `none`/any error → render nothing. Countdown text computed from window times, UTC-safe.
- [ ] **Step 2: Verify.** Volunteer-assigned account shows card and navigates with correct `sessionId`; unassigned account and API-failure (backend stopped) show no card and no error. `npm run type-check` PASS.
- [ ] **Step 3: Commit.** `git add src/modules/student/pages/home.vue && git commit -m "feat(student): show volunteer entry card on profile via volunteer-window"`

### Task 7: Final verification + cleanup

**Files:**
- Delete: `scripts/verify-volunteer-hmac.mjs` (throwaway)
- Modify: only fixes found by verification.

- [ ] **Step 1: Delete the parity script.** `git rm scripts/verify-volunteer-hmac.mjs`. Grep for leaks: `grep -rn "secret" src/ --include="*.vue" --include="*.ts" | grep -iv "secretKey.*ref\|secret_key.*map" ` — expect only in-memory refs, mappers, and API field names; no `console.log`, no storage.
- [ ] **Step 2: Full checks.** Run: `npm run type-check` (PASS) then `npm run build:h5` (PASS, `uqrcode` compiles).
- [ ] **Step 3: End-to-end scan test in WeChat webview.** Generate a real QR on the shift page, scan with a second device as a student: lands on `attendance-entry` → confirm page shows Volunteer flow → attendance marked; a >10s-old QR (previous rotation) rejects with expired copy. Record results in the final commit message body or PR description.
- [ ] **Step 4: Commit.** `git add -A && git commit -m "chore(volunteer): remove parity script, final verification"` (or `fix(...)` commits per finding, one per issue).
