# Design: Decouple Volunteer Tasks from the Attendance Window

- **Date:** 2026-11-17
- **Status:** Approved for spec review (no implementation yet)
- **Scope:** Frontend contract + homepage entry point; backend contract request

## 1. Context and problem

The Special Check feature is governed by its own **activity-wide, president-opened
window** and requires the volunteer to be **on shift** for a session of that
activity. It has no dependency on the **attendance window** (the session-scoped
window used by the normal attendance-checking QR flow). This is documented in
`docs/FRONTEND_SPECIAL_CHECKS_API_GUIDELINE.md` (§1, §3.3, permission matrix).

The current uncommitted frontend work moved the Special Check entry **out of**
`volunteer-shift.vue` and onto the student homepage. `volunteer-shift.vue` was
returned to its original attendance-only flow. The new test
`src/modules/volunteer/tests/special-check-entry.test.mjs` encodes this intent:
*"the Special Check entry lives on Home, not on the shift QR page"* asserts
`assert.doesNotMatch(shift, /Special Check|VOLUNTEER_SPECIAL_CHECK_SCAN/)`.

**The defect:** on the homepage, both "Show attendance QR" and "Special Check"
live inside one `v-if="showVolunteerCard"` block
(`src/modules/student/pages/home.vue`, around line 594). That block's visibility
comes from `hasActiveVolunteerWindow(...)`, which is `true` only when
`GET /me/volunteer-window` reports status `ready` or `upcoming` — i.e. only when
the president created an attendance window. Consequently Special Check is hidden
whenever no attendance window exists, and `openSpecialCheck()` additionally
returns early because `volunteerWindow.sessionId` is `null`.

**Broader concern:** "volunteer" is a role that can carry several distinct tasks
(attendance checking and Special Check today, others later). Tasks are siblings;
none should depend on the attendance window. The president should eventually be
able to grant different tasks to different volunteers.

## 2. Goals

1. Special Check entry on the homepage is visible for a volunteer regardless of
   whether any attendance window exists.
2. Introduce a general **volunteer task** mechanism that can carry future task
   types without a new discovery endpoint per task.
3. Leave the existing volunteer shift / attendance QR flow completely unchanged
   in this work.
4. Keep the current Special Check UX: tapping the entry starts the volunteer
   shift if needed, then opens the scanner.

## 3. Non-goals (explicitly out of scope)

- No changes to `src/modules/volunteer/pages/volunteer-shift.vue`.
- No president-side UI to toggle task grants (follow-up).
- No migration of the attendance card to the new tasks endpoint (follow-up).
- No changes to special-check scanner/QR pages or their tests.

## 4. Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | Add one generic backend endpoint `GET /me/volunteer/tasks` | One round trip; future task types need no new endpoint |
| D2 | Tasks are **explicit grants per assignment**, not derived from "is assigned" | Lets the president give different tasks to different volunteers |
| D3 | New assignments default to granting all current task types | Preserves current behavior until a grant is narrowed |
| D4 | A task whose own window is closed still appears; only removing the grant/assignment removes the card | Assignment decides visibility; state decides affordance |
| D5 | Homepage renders an independent Special Check card sourced from the tasks endpoint; attendance card stays on `/me/volunteer-window` | Unblocks Special Check without touching attendance behavior |
| D6 | Keep `openSpecialCheck()` start-shift-then-open-scanner behavior, but take IDs from the task, not from the attendance window | Avoids the expensive `resolveVolunteerActivityId()` activity scan |
| D7 | Backend grant storage now; president toggle UI later | Smallest change that makes future differentiation possible |

## 5. Backend contract to request

### 5.1 Endpoint

```
GET /api/me/volunteer/tasks
```

Response (shape proposed; exact field names negotiable with backend):

```json
{
  "tasks": [
    {
      "type": "ATTENDANCE | SPECIAL_CHECK | <future>",
      "activity_id": 789,
      "activity_title": "Annual Hackathon",
      "org_name": "Green Club",
      "session_id": 12,
      "session_number": 1,
      "is_on_shift": false,
      "state": {
        "...": "task-specific payload"
      }
    }
  ]
}
```

For `SPECIAL_CHECK`, `state` at minimum: `{ "window_open": boolean,
"total_marked": number }`.

### 5.2 Rules the backend must guarantee

- Only tasks the current user is **granted** for an active volunteer assignment
  are returned.
- A task is returned even when its own window is closed; only an inactive
  assignment or a removed grant hides it.
- `session_id` is a session of the activity to which the volunteer is assigned;
  needed by the frontend to start a shift.
- A newly created assignment grants all current task types by default (D3).
- The president must be able to write grants per assignment via an endpoint or
  an extension of the existing assignment endpoint (UI comes later, D7).

### 5.3 Behaviors to confirm with backend

1. `GET /sessions/{id}/volunteer/start` succeeds with **zero attendance windows**
   in the response (`activeWindows: []`).
2. The new tasks endpoint returns an assigned session even when no attendance
   window exists.

If either is false, full decoupling is impossible and the design must be
revisited with the backend team before implementation.

## 6. Frontend design

### 6.1 Data layer — new files / additions

- `src/app/data/models/volunteer-tasks.models.ts` (new file): a discriminated
  union `VolunteerTask` keyed by `type`, with defensive mappers following the
  existing `mapVolunteer*` conventions in `volunteer.models.ts` (`readString`,
  `readNumber`, nullable helpers).
- `src/app/core/constants/api.constants.ts`: add `MY_TASKS: '/me/volunteer/tasks'`
  to `VOLUNTEER_ENDPOINTS`.
- `src/app/data/api/volunteer.api.ts`: add `getMyVolunteerTasks(): Promise<VolunteerTask[]>`
  using `unwrapApiPayload`.
- A small composable at `src/modules/volunteer/composables/use-volunteer-tasks.ts`
  that loads on `onShow`, refreshes on demand, and yields an empty list on any
  failure (background entry check; no toast).

Existing `VolunteerHomeWindowResponse`, `hasActiveVolunteerWindow`,
`isVolunteerWindowReady`, `isVolunteerWindowUpcoming`, `getMyVolunteerWindow`,
and the attendance countdown/card copy in `home.vue` **remain unchanged** (D5).

### 6.2 Homepage — `src/modules/student/pages/home.vue`

- Add an independent Special Check card **outside** the `showVolunteerCard`
  block, rendered when the tasks list contains a granted `SPECIAL_CHECK` task.
  It is not nested in, or conditioned by, the attendance card.
- Card content: activity/org/session context from the task, plus copy reflecting
  `state.window_open` (window open vs. closed). The card itself is always shown
  for a granted task (D4).
- Replace `openSpecialCheck()` (current lines ~307–349):
  - Read `activityId` and `sessionId` directly from the triggering task.
  - Drop `resolveVolunteerActivityId()`, `cachedSpecialCheckActivity`, and the
    null-`sessionId` early return.
  - Still call `startVolunteerShift(sessionId)` and treat
    `ALREADY_ON_SHIFT` as success; show server/other errors as a toast.
  - Keep the `isOpeningSpecialCheck` guard against double taps.
  - Navigate to `VOLUNTEER_SPECIAL_CHECK_SCAN?activityId=<activityId>`.
- Load the tasks list in the existing `onShow` handler alongside
  `loadVolunteerWindow()`.
- Remove only `resolveVolunteerActivityId` and `extractErrorCode` from the
  `volunteer.api.ts` / `volunteer.models.ts` imports. Keep `ApiError`,
  `startVolunteerShift`, `getMyVolunteerWindow`, `hasActiveVolunteerWindow`,
  and `isVolunteerWindowReady` — the attendance card and countdown still use
  them. Delete `cachedSpecialCheckActivity`.

### 6.3 `volunteer-shift.vue`

No changes.

## 7. Error handling

- Tasks endpoint failure → empty list, no toast (consistent with the existing
  silent volunteer-window background check).
- Unknown `type` values → skip rendering a card, so an older app version never
  shows a broken entry for a task it cannot perform.
- Shift-start failure: `ALREADY_ON_SHIFT` → proceed; other `ApiError` → show
  `error.message` or a generic toast; network/other → generic toast.

## 8. Tests

- `src/modules/volunteer/tests/special-check-entry.test.mjs`:
  - Replace the stale *"Home hides Special Check when the volunteer has no
    active window"* assertion with the inverse: a granted `SPECIAL_CHECK` task
    produces a visible Home entry even when `/me/volunteer-window` status is
    `none`.
  - Update the harness to mock the tasks API (alongside the existing
    `getMyVolunteerWindow` mock) and assert navigation uses task-provided IDs,
    with no `resolveVolunteerActivityId` calls.
  - Keep the assertion that `volunteer-shift.vue` contains no Special Check
    entry.
- Add mapper tests for the new `VolunteerTask` union (window open/closed,
  unknown type, malformed payloads).
- Leave `special-check-scan-lifecycle.test.mjs`,
  `special-check-scan-confirm.test.mjs`, and `special-check-qr-lifecycle.test.mjs`
  untouched.

## 9. Draft message to backend team

> We are decoupling Special Check from the attendance window. The frontend has
> no way to discover "which volunteer tasks do I have" without an attendance
> window: `/me/volunteer-window` is attendance-only, `/auth/me` carries no
> volunteer data, and `volunteer/status` requires an `activityId` up front.
> Could you add `GET /api/me/volunteer/tasks` returning the granted tasks for
> the current user, each with `type`, activity/session context, `is_on_shift`
> and task-specific `state` (for `SPECIAL_CHECK`: `window_open`, `total_marked`)?
> Grants should be per assignment, defaulting to all current task types so
> nothing changes for existing volunteers, and a task should still be returned
> when its own window is closed. Please also expose a way to write those grants
> (UI on our side later). Two things to confirm: does
> `/sessions/{id}/volunteer/start` work when `activeWindows` is empty, and will
> the tasks endpoint return an assigned session when no attendance window
> exists?

## 10. Follow-ups (not in this plan)

1. Migrate the attendance card / volunteer shift QR onto the tasks model.
2. Add president UI to toggle task grants per volunteer.
3. Remove `/me/volunteer-window` and its model/predicates once nothing uses them.

## 11. Acceptance criteria

- A volunteer with a granted `SPECIAL_CHECK` task and **no attendance window**
  sees the Special Check entry on the homepage.
- Tapping it starts the shift (or tolerates `ALREADY_ON_SHIFT`) and opens the
  Special Check scanner with the task's `activityId`.
- The attendance card and `volunteer-shift.vue` behave exactly as before.
- All existing scanner and QR tests pass; updated entry tests pass.
