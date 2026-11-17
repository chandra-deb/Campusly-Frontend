# Design: Current Volunteer Assignment and Special Check (Frontend)

- **Date:** 2026-11-18
- **Status:** Revised for review; no implementation yet
- **Scope:** Frontend only. Backend is implemented separately.
- **Supersedes:** `2026-11-17-volunteer-tasks-design.md` (task-grant approach is not used for this MVP).

## 1. Context

Special Check is governed by an activity-wide, president-controlled window. It
requires an active on-shift volunteer assignment for a session of the activity,
but does **not** require an attendance window. The current Home entry is nested
inside the attendance card, which depends on `GET /me/volunteer-window`; a
volunteer therefore cannot discover Special Check when no attendance window
exists.

The backend is adding one discovery endpoint returning at most one current
assignment. Volunteers work on one activity at a time, so Home needs one
assignment with both attendance and Special Check options when available. There
is no task-grant system in this MVP.

## 2. Decisions

1. **Single source for Home.** Home uses `GET /me/volunteer/current` instead of
   `/me/volunteer-window` for this card. The old endpoint and its model stay in
   the repository but become unused by Home.
2. **Dedicated start page.** A new `special-check-start.vue` page owns the
   explicit "Start shift" action. Home → start page → scanner. This mirrors the
   attendance flow and keeps all shift bookkeeping for this pass in one place;
   scanner-side end-on-leave is deferred (decision 5).
3. **Both IDs on the entry path.** Home and the start page carry `activityId`
   and `sessionId` from the one selected assignment, so the two options never
   mix contexts. The scanner only needs `activityId` today (§5.3).
4. **Server-time countdown.** The discovery response's `server_time` plus
   locally measured elapsed time is the clock for the attendance countdown;
   the device clock never decides window state.
5. **Scanner cleanup deferred.** `special-check-scan.vue` is not modified in
   this pass. The start page still handles cleanup for starts that never reach
   the scanner (navigation failure / backing out mid-start). Ending the shift
   when the volunteer *leaves the scanner* is a follow-up; until then a shift may
   remain active on the server, and a later start is tolerated via
   `ALREADY_ON_SHIFT`. The start page tells the volunteer that the shift is
   shared with attendance.
6. **Defensive mappers.** All payloads are mapped defensively (tolerating null,
   missing, wrong-typed fields, and `server_time` as ISO string or Unix
   seconds), consistent with existing `volunteer.models.ts` conventions.

## 3. Assumed backend contract

`GET /api/me/volunteer/current` (existing prefix/envelope apply):

```json
{
  "server_time": "2026-11-17T10:30:00Z",
  "assignment": {
    "activity_id": 789,
    "activity_title": "Annual Hackathon",
    "org_name": "Green Club",
    "session_id": 12,
    "session_number": 1,
    "activity_ends_at": "2026-11-17T12:00:00Z",
    "attendance": {
      "status": "ready",
      "window": { "id": 45, "starts_at": "...", "ends_at": "..." }
    },
    "special_check": { "window_open": true }
  }
}
```

- `assignment` is `null` when no eligible assignment exists.
- `server_time` is present even when `assignment` is `null`.
- `attendance.status` is `ready`, `upcoming`, or `none`; its `window` is `null`
  for `none`.
- An eligible assignment is returned even with no attendance window and a
  closed Special Check window.
- The response contains no shift secret.
- No shift identifiers: `end` addresses a session, so a delayed end can affect a
  newer shift for that session. Do not schedule delayed automatic retries.

Field names are taken from the design; if backend settles on different names,
the change is contained to the new mapper.

## 4. Files and responsibilities

### New files

- `src/app/data/models/volunteer-current-assignment.models.ts`
  - Types: `CurrentAssignment`, `CurrentAssignmentAttendance`,
    `CurrentAssignmentWindow`, `CurrentVolunteerAssignmentResponse`,
    `CurrentAttendanceStatus`.
  - `mapCurrentVolunteerAssignmentResponse(raw)`: unwraps the API envelope,
    normalizes `server_time`, validates `activity_id`/`session_id` (invalid →
    `assignment: null`), defaults `status` to `none`, and coerces
    `special_check.window_open` to boolean.
  - Pure helpers: `currentServerNowMs(response, nowMs)`,
    `hasCurrentAttendanceWindow(assignment)`,
    `currentAssignmentIdentity(assignment)` (`"activityId:sessionId"`).
- `src/modules/volunteer/composables/use-current-assignment.ts`
  - Loads the current assignment on demand; returns reactive `data`,
    `syncedAtMs`, `loading`, and `load()`. Any failure yields
    `data = { serverTime: null, assignment: null }` with no toast (silent
    background check). No lifecycle hooks inside the composable — callers call
    `load()` from their own `onShow`/`onLoad`.
- `src/modules/volunteer/pages/special-check-start.vue`
  - Start page (see §5.2).
- `src/modules/volunteer/tests/special-check-start.test.mjs`
  - Start-page behavior tests (see §6).

### Modified files

- `src/app/core/constants/api.constants.ts` — add
  `MY_CURRENT_ASSIGNMENT: '/me/volunteer/current'` to `VOLUNTEER_ENDPOINTS`.
- `src/app/data/api/volunteer.api.ts` — add
  `getMyCurrentVolunteerAssignment()` using `unwrapApiPayload` and the new
  mapper. Keep existing functions unchanged.
- `src/app/routes/app-routes.ts` — add
  `VOLUNTEER_SPECIAL_CHECK_START`, mark it protected.
- `src/pages.json` — register the start page.
- `src/modules/student/pages/home.vue` — use the new discovery (see §5.1).
- `src/modules/volunteer/pages/volunteer-shift.vue` — remove the duplicate
  Special Check entry (function, template card, styles, now-unused imports);
  preserve attendance flow.
- Tests: `special-check-entry.test.mjs`, plus new mapper/start tests.

### Unchanged files

- `src/modules/volunteer/pages/special-check-scan.vue` — not edited in this pass
  (see §5.3). The scanner keeps receiving `activityId`; passing `sessionId` as
  well is harmless but not required by the deferred scope.
- `/me/volunteer-window` endpoint, model, and its predicates — left in place,
  simply unused by Home.

## 5. Behavior

### 5.1 Home

- On `onMounted` and `onShow`, call `load()`. `loading` failures are silent and
  never display data belonging to another assignment (the whole snapshot is
  replaced on each load).
- The card is shown iff `assignment !== null`; it displays activity title, org
  name, and session number.
- **Attendance option** is shown when `attendance.status` is `ready` or
  `upcoming` and a window is present:
  - `ready` → "Active now" and the existing route to `VOLUNTEER_SHIFT` with
    `sessionId`.
  - `upcoming` → "Opens in Nm" computed from
    `currentServerNowMs(response)` and `window.startsAt`; route as above.
- **Special Check option** is shown for the selected assignment regardless of
  attendance state and even when `special_check.window_open` is `false`. It
  displays the window state; Start is disabled while closed, and a Refresh
  button reloads discovery.
- `openSpecialCheck()` is guarded against double taps and navigates to
  `VOLUNTEER_SPECIAL_CHECK_START?activityId=<id>&sessionId=<id>`. It does **not**
  start a shift on Home. `resolveVolunteerActivityId`, the per-session activity
  cache, and the old early return on a null `sessionId` are removed. (The
  scanner is still opened with both IDs by the start page; the extra parameter
  is harmless while scanner cleanup is deferred.)
- Remove now-unused imports: `getMyVolunteerWindow`,
  `resolveVolunteerActivityId`, `hasActiveVolunteerWindow`,
  `isVolunteerWindowReady`, `extractErrorCode`,
  `VolunteerHomeWindowResponse`.

### 5.2 Start page

- `onLoad` reads `activityId` and `sessionId`. Missing/invalid IDs → error state
  with a Back action.
- On load and when Refresh is tapped, re-fetch the current assignment:
  - `null` or identity mismatch (`activityId`/`sessionId` differ from the query)
    → error state "Your assignment changed. Return to Home and retry."; Start
    stays disabled.
  - `special_check.window_open === false` → closed state with explanation and
    Refresh; Start disabled.
  - otherwise → ready state.
- Copy makes the shared-shift consequence explicit: starting Special Check
  affects the attendance QR for the same session; returning to attendance
  requires starting its shift again. No promise is made to preserve an existing
  shift.
- **Explicit Start** re-checks the window immediately before starting:
  refresh failure, null/changed assignment, or a closed window all abort the
  start and return to the ready/error state for retry. Start is disabled while
  in flight (double-tap guard).
- On Start, call `GET /sessions/{session_id}/volunteer/start`. An empty
  `active_windows` list is valid for Special Check and is not an error.
  `ALREADY_ON_SHIFT` is treated as success, matching the existing app behavior.
  Other failures show the server message (or a generic message) with retry.
- On success, navigate to `VOLUNTEER_SPECIAL_CHECK_SCAN` with both IDs (the
  scanner currently reads only `activityId`).
  - If navigation fails, attempt `endVolunteerShift(sessionId)` once. If cleanup
    succeeds, allow a fresh retry; if it fails, show an uncertain state and do
    **not** auto-start or auto-retry cleanup.
  - Track a `shiftStarted` flag so backing out while a start/navigation is in
    flight triggers best-effort end for the started session.
- `onShow` after a successful start that was navigated away from refreshes the
  window state so backing out of the scanner allows a fresh attempt.
- Do not end on mere page hiding (permission prompts / app backgrounding).

### 5.3 Scanner — unchanged (deferred)

`special-check-scan.vue` is not edited in this pass. Its existing status poll
already handles a window closing after entry (400 responses refresh state), and
the camera/QR/manual behavior is already working.

Deferred to a follow-up: reading `sessionId` from the query and attempting
`endVolunteerShift(sessionId)` once on leave (never on hide). Until then, a shift
started by this flow may remain active on the server; a subsequent start is
tolerated via `ALREADY_ON_SHIFT`, and the start page explains that the shift is
shared with attendance.

### 5.4 Attendance shift page

Remove `openSpecialCheck()`, the `special-check-card` template block, its styles
(including the desktop media-query rule), and the now-unused `APP_ROUTES` /
`toPageUrl` imports. Keep the attendance start/QR/scan/end flow exactly as is.

## 6. Testing

Run with `npm test` (requires `npm install` first — dependencies are absent in
this checkout). Existing suite has pre-existing failures unrelated to this work;
capture a baseline before edits and do not regress it.

- **New mapper tests** (`volunteer-current-assignment.models.test.mjs`):
  null assignment, ISO/Unix `server_time`, malformed/absent fields, status
  normalization, invalid IDs, `currentServerNowMs`, identity helper.
- **`special-check-entry.test.mjs`** (updated):
  - Home renders Special Check with no attendance window.
  - Both options use the same activity/session IDs.
  - Closed window is shown with Start disabled; Refresh reloads.
  - Countdown uses discovery `server_time` + elapsed time.
  - No `resolveVolunteerActivityId` calls; no shift start from Home; navigation
    goes to the start page with both IDs; double-tap guard.
  - `volunteer-shift.vue` still contains no Special Check entry.
- **New `special-check-start.test.mjs`**: closed window blocks start; changed
  assignment blocks start; failed refresh blocks start; empty `active_windows`
  start succeeds; `ALREADY_ON_SHIFT` tolerated; start error shows message and
  allows retry; double tap; navigation failure cleanup success and failure; back
  out during in-flight start; no end on `onHide`.
- Scanner tests (`special-check-scan-lifecycle.test.mjs`,
  `special-check-scan-confirm.test.mjs`, `special-check-qr-lifecycle.test.mjs`)
  are **not modified** in this pass; they must remain green unchanged.

## 7. Acceptance criteria

- A volunteer can discover and start Special Check without an attendance window.
- Home shows at most one current assignment and presents both options with
  consistent activity/session context when available.
- Attendance countdown follows server time, not device time.
- Starting is explicit on a dedicated page; a start that never reaches the
  scanner is cleaned up once.
- The attendance flow remains functional and no longer contains a Special Check
  entry.
- The working scanner is unchanged.

## 8. Out of scope / deferred

- Backend selection/ranking logic and its tests.
- Task grants, grant UI, and grant migration.
- New QR/scan behavior, `sendBeacon`, or `keepalive` transport changes.
- Removing `/me/volunteer-window` from the codebase (it simply becomes unused by
  this card; migrating it is a later pass).
- **Deferred follow-up:** scanner-side `sessionId` parsing and end-on-leave
  cleanup. Its acceptance criterion ("leaving the scanner attempts to end the
  shift") is intentionally not delivered in this pass.
