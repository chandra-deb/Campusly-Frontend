# Special Student Checks (Activity-Wide) — UI/UX Design Spec

**Date:** 2026-11-17
**Status:** Design approved by user; pending writing-plans
**Path:** Architectural (brainstorming skill)
**Branch:** `feat/special-checks` (to be created at implementation)

## 1. Goal

Design the UI/UX for the **Special Student Check** feature in the uni-app H5
client (`cams-h5`). A Special Check is an *activity-wide, flag-only* mark with
the scanning direction reversed from normal attendance: the **student shows a
rotating QR** and the **volunteer scans it** (or marks manually). It must never
be presented as attendance, a stamp, or a certificate requirement.

The authoritative API contract is
`docs/FRONTEND_SPECIAL_CHECKS_API_GUIDELINE.md`; this spec covers only the
frontend design. (A Flutter/Dart guide exists in the backend docs but is out of
scope here.)

## 2. Scope (agreed with user)

- All three roles, end to end: President window control + marks list, Student
  rotating QR + history, Volunteer scan + manual fallback.
- Follow the existing attendance / volunteer-shift patterns and the "Vibrant
  Campus" design system (theme tokens, `up-` components, defensive mappers).
- Platform: H5 in this repo. Native / MiniProgram camera scanning is out of
  scope (see Risks).
- Out of scope: backend changes, Flutter client, restructuring existing pages.

## 3. Approach — dedicated pages per role (Approach 2, user-approved)

Add one focused page per role inside the existing role modules, linked from the
natural entry point, rather than embedding into the already-large
`volunteer-shift.vue` / `president-activity-detail.vue` pages (Approach 1) or
creating a cross-role module (Approach 3). Each screen stays small, independently
testable, and lives where users already look for that role's actions.

## 4. Shared foundations

### 4.1 User-facing language

- Feature name: **"Special Check"** (matches the API).
- Actions: "Open Special Check" (president), "Mark as Special" (volunteer),
  "Marked Special" (badge).
- Avoid all attendance / stamp / certificate wording. A neutral explainer —
  *"An organizer-only flag for this activity"* — may appear on each screen.
  Do **not** list what the flag "doesn't affect," to avoid planting those ideas.

### 4.2 Entry points & routes

| Role | Entry point | New page |
|---|---|---|
| Student | conditional "Special Check" entry on `activity-detail`, shown when the student is registered | `modules/student/pages/special-check-qr.vue` |
| Volunteer | "Special Check" entry on `volunteer-shift`, gated by on-shift, passing the current session's `activityId` | `modules/volunteer/pages/special-check-scan.vue` |
| President | "Special Checks" entry on `president-activity-detail` | `modules/president/pages/president-special-checks.vue` |

- Register three routes in `src/pages.json` and `APP_ROUTES` /
  `PROTECTED_ROUTES` in `src/app/routes/app-routes.ts`.
- Special checks are **activity-wide, not session-scoped** — the volunteer page
  must use the session's `activityId`, never the session id, for all calls.

### 4.3 New data-layer files

| File | Purpose |
|---|---|
| `src/app/core/constants/api.constants.ts` | add `SPECIAL_CHECK_ENDPOINTS` for all 10 routes (open/close/window/list, my-qr, me-history, volunteer status/scan/mark-manual/registered-students). |
| `src/app/data/models/special-check.models.ts` | interfaces + defensive mappers (`readString`/`readNumber` style) for: window, list item, activate-QR, scan result, volunteer status, student search, my history. Mirror `volunteer.models.ts`. |
| `src/app/data/api/special-checks.api.ts` | `request()` wrappers + mappers, mirroring `volunteer.api.ts`. Search response has its own top-level `results` key (do not run `unwrapApiPayload`). |
| `src/app/core/crypto/special-check.ts` | `specialQrToken(secret, studentId, activityId, interval)` built on the existing `hmacSha256Hex()` primitive. |

**Crypto note:** the existing `hmac.ts` uses a **5s** interval with a
`{studentId}:{windowId}:{interval}` message (`volunteerToken`). Its primitive
`hmacSha256Hex` is reusable, but `currentInterval` / `volunteerToken` are
**not**. Special checks require:
- interval = `floor(serverSec / 30)` (30 seconds),
- message = `"{student_id}:{activity_id}:{interval}"`,
- token = first 16 lowercase hex chars of HMAC-SHA256,
- QR text = `"{student_id}:{activity_id}:{token}"`.

Secrets (`secret_key`) are held in component refs only — never persisted,
logged, or sent anywhere except local HMAC computation.

### 4.4 Scanner technology

- New dependency **`html5-qrcode`** (pin the installed version — v2/v3 APIs
  differ), embedded in the volunteer Scan tab.
- Decoded text is posted **verbatim** as `qr_payload` — no parsing or
  re-encoding. Continuous scan with a busy-lock; `stop()`/`clear()` on unmount.
- QR *generation* (student side) remains `uqrcodejs` (already installed).
- Camera-denied / no-camera → auto-switch to the manual-mark tab with an inline
  notice; the manual fallback is mandatory, not optional.

### 4.5 Polling / timers (user-confirmed)

- **Volunteer:** poll `volunteer/status` every **3s** while the page is visible;
  stop on unmount or when the window closes.
- **President:** **no auto-polling.** Refresh the marks list on pull-to-refresh
  (`enablePullDownRefresh`) and after each open/close action. Accepted trade-off:
  the list is not truly "live."
- **Student:** a **1s local tick** while the QR is visible (mirrors the existing
  `nowMs` timer in `volunteer-shift.vue`) drives the countdown and 30s rotation.
  Derive the rotation phase from `server_time` + elapsed local time, not the
  device clock.

All timers and the debounce handle are cleared on unmount.

## 5. Screen designs

### 5.1 Student — `special-check-qr.vue`

- **Active state:** centered `uqrcodejs` QR (~260px) on a rounded card; student
  name + university ID below; a countdown bar/ring ("Refreshes in 27s") ticked
  every 1s; primary instruction "Show this QR to a volunteer" (makes the
  reversed direction explicit); a "Refresh now" ghost button (re-calls `my-qr`
  → fresh secret, old QR invalidated); a quiet "Don't use a screenshot — the
  code changes every 30s" hint.
- **Inactive / error state** (`my-qr` 400/404): render **no QR** — show the
  server `message` verbatim in a card, a generic "Ask the president to open
  Special Check" line, and a "Try again" button.
- **History:** "My Special Check history" list from `/me/special-checks`
  (activity title, date, method) below the QR.
- States: loading, active, error, QR-render failure.

### 5.2 Volunteer — `special-check-scan.vue`

- On load call `volunteer/status`; gate everything on `window_open` + on-shift.
  Closed window → a "not open right now" card with last-known `total_marked`;
  the 3s poll flips it live automatically; no scanner shown while closed.
  403/404 → no-permission card.
- Two tabs: **Scan QR** / **Mark manually**.
  - *Scan tab:* embedded `html5-qrcode` (rear camera, fps 10, qrbox 250),
    busy-lock on decode, raw text → `POST /scan`. Result banner: `MARKED` =
    green success with student info; `ALREADY_MARKED` = **neutral info**
    (blue/grey) with the original marker/time — never red. Banner auto-dismisses,
    scanning resumes. Camera denied/no camera → auto-switch to manual tab.
  - *Manual tab:* search input (300ms debounce, min 2 chars, no API call below
    that → show hint), result rows (name / university ID / dept·year), select →
    confirm sheet "Mark <name> as Special?" → `POST /mark-manual` → same result
    banner. All actions disabled in flight.
- Header shows activity title + `total_marked`. On window close, stop the
  scanner and switch to the closed state.

### 5.3 President — `president-special-checks.vue`

- **Window status card:** big pill **Open / Closed / Never opened** (`id: 0`),
  with `opened_at`, `closed_at`, opener, `total_marked`.
  - CTA "Open Special Check" → `POST window/open` (201; `409` → "already open"
    toast + refresh).
  - CTA "Close Special Check" behind a confirm modal warning *"This
    invalidates all student QR codes immediately. Marks are kept."* →
    `POST window/close` (200; `400` → refresh state).
- **Marks list** ("Marked students (N)"): rows with name, university ID,
  dept·year, method badge (`QR_SCAN` / `MANUAL`), `marked_at`, `marked_by_name`,
  and a muted "invalid" tag for `is_valid: false`; newest first; empty state.
  Refresh via pull-to-refresh + after each open/close.

## 6. Error & edge-case handling

Single shared rule: extract `message` from the CAMS envelope and show it
**verbatim**; branch only on HTTP status and the scan `status` field — never
parse message text (these endpoints have no stable `error_code`).

| Status | UI behavior |
|---|---|
| `400` | show `message`, refresh window status (window closed, not registered, invalid/expired QR, wrong activity, off-shift) |
| `401` | re-authenticate via existing interceptor |
| `403` | no-permission card |
| `404` | show `message` + refresh context (not a volunteer / activity or student not found) |
| `409` | "already open" toast + refresh (president) |
| `422` | local input validation before any call (search `q` < 2 chars, missing field) |
| `200 ALREADY_MARKED` | neutral info banner with the **original** mark's details, never an error style |

Edge cases:

- Duplicate scan/manual mark → always `200 ALREADY_MARKED`, never 409; show the
  original marker/time.
- Close → all secrets invalidated, marks kept; reopen → students must re-call
  `my-qr`. Each page calls fresh on load, so no secret survives navigation;
  clear in-memory secrets on unmount.
- Clock drift → derive the 30s phase from `server_time` + elapsed local; keep
  the 1s tick purely visual. Accepted limitation: the student screen has no
  window-status endpoint, so a mid-display window close is discovered only
  when the volunteer's scan returns 400.
- Scanner lifecycle → single instance, busy-lock + in-flight disable,
  `stop()`/`clear()` on unmount; window closing mid-scan (detected by the 3s
  poll) stops the scanner and flips to the closed state.
- Manual search below 2 chars → no request; confirm sheet prevents accidental
  marks; camera-denied → auto manual fallback.
- Marks list renders the full backend response (no pagination API); virtualize
  only if it becomes a real problem.

## 7. Testing strategy

- Unit tests (repo's `node --test` `.mjs` pattern): `specialQrToken` against a
  fixed vector (HMAC-SHA256, 16 hex chars, correct message/interval); all model
  mappers (missing/null fields); status→UI mapping helpers.
- API-client tests mocking `request`: each endpoint's URL/method/body and raw
  `qr_payload` passthrough.
- Manual verification on a dev build with a mocked backend for the three
  screens: closed-window states, `ALREADY_MARKED`, camera-denied fallback, 30s
  rotation/countdown, pull-to-refresh, confirm sheets.
- Install `html5-qrcode` (pin version); add three routes and
  `enablePullDownRefresh` on the president page.

## 8. Risks / open items

- **Camera in WeChat webview:** this H5 app is commonly opened inside the
  WeChat webview; `getUserMedia` support there (especially iOS) can be
  restricted, which would break `html5-qrcode` scanning. The mandatory manual
  fallback covers this, but if browser camera access proves unreliable, native
  `uni.scanCode` will be needed — out of scope for this pass, flag for
  implementation verification.
- **No live president feed** is an explicit accepted trade-off (Section 4.5).
- Backend follow-up recommended in the API doc (stable `error_code`) would let
  UI branch on error codes instead of HTTP status; not assumed here.

## 9. Integration checklist (from API doc §10)

- [ ] Bearer token on every call (handled by `http.client`).
- [ ] President: open (201) / close (200) / status + list refresh; handle 409 / 400.
- [ ] Student: `my-qr` on open; secret in memory only; HMAC QR rotates every 30s
      using `server_time` with countdown.
- [ ] Student shows server `message` on 400 instead of a broken QR.
- [ ] Volunteer polls status every 3s while visible; scanning disabled when
      `window_open` is false.
- [ ] `html5-qrcode` posts raw decoded text as `qr_payload`; duplicate callbacks
      guarded; scanner stopped/cleared on unmount.
- [ ] Camera permission / no-camera falls back to manual marking.
- [ ] `MARKED` vs `ALREADY_MARKED` handled with distinct (non-error for duplicate)
      UI states.
- [ ] Manual search debounced (≥2 chars) and sends `student_number`
      (university ID).
- [ ] In-flight actions disabled to avoid duplicate submissions.
- [ ] Errors branch on HTTP status / `status` field and display `message`; no
      message-text parsing.
- [ ] After window reopen, students are prompted to refresh their QR.
- [ ] Special marks are never presented as attendance/stamps/certificates.
