# Design: Current Volunteer Assignment and Special Check

- **Date:** 2026-11-17
- **Status:** Revised for review; no implementation yet
- **Scope:** Current-assignment discovery, Home entry, and Special Check shift lifecycle

## Problem

Special Check has an activity-wide, president-controlled window. It requires an
active, on-shift volunteer assignment for a session of the activity, but does
not require an attendance window. The current Home entry is nested inside the
attendance card, which depends on `/me/volunteer-window`; consequently a
volunteer cannot discover Special Check when there is no attendance window.

Volunteers work on one activity at a time. Home needs one current assignment,
with both attendance and Special Check options when they are available for that
activity. A general task-grant system is unnecessary for this MVP.

## Decisions and scope

- Add one backend discovery endpoint returning at most one current assignment.
- Keep the existing authorization rule: an active assignment and an active shift
  for a session of the activity permit Special Check. No task grants, grant
  management, or grant migration are introduced.
- Show Special Check independently of the presence of an attendance window.
  Home displays both options when the selected assignment has a usable attendance
  window and its activity has a Special Check window.
- Before entering the scanner, the volunteer sees a start-shift screen, as in
  the attendance flow. Starting the shift is an explicit user action.
- The scanner attempts to end that session's shift when the volunteer leaves.
  This is best effort: closing a browser or losing connectivity can prevent the
  request from reaching the server.
- Existing attendance QR behavior and the current start/end APIs remain in use.
  Remove the existing Special Check entry from the attendance shift page so
  Home is the entry point for this flow.

## Backend: current assignment

Proposed endpoint: `GET /api/me/volunteer/current`. The application's existing
API prefix and response envelope apply. Names are subject to backend agreement.
Return `assignment: null` when no eligible assignment exists. Otherwise return
one object with at least:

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
      "window": {
        "id": 45,
        "starts_at": "2026-11-17T10:00:00Z",
        "ends_at": "2026-11-17T11:00:00Z"
      }
    },
    "special_check": { "window_open": true }
  }
}
```

Include `server_time` even when `assignment` is null. Attendance status is
`ready`, `upcoming`, or `none`; its window is null for
`none`. An eligible assignment is returned even if there is no attendance
window and Special Check is closed. The response contains no shift secret.

### Eligibility and selection

Use the backend's UTC server time and normalize activity ends, session starts,
and attendance window times with `ensure_timezone_aware`, as in the attendance
service. Consider only the current student's active assignments, excluding
cancelled sessions and `DRAFT`, `CANCELLED`, or `ARCHIVED` activities. Allow
`PUBLISHED`, `ACTIVE`, and `COMPLETED` activities, subject to the cutoff.
Following the attendance window's inclusive closing boundary, an assignment is
eligible through `activity.end_date + 1 hour` and becomes ineligible when
`now > activity.end_date + 1 hour`, including when a Special Check window is
still open. This is the end of the whole
activity, not the end of the assigned session. The backend currently derives
`activity.end_date` from the latest session end. If the activity end is missing,
exclude that assignment and log the invalid data; do not retain it indefinitely.

Rank eligible assignments in this order:

1. An assignment with a currently open volunteer attendance window for its
   session, or an open Special Check window for its activity.
2. Otherwise, an assignment whose session has not started, ordered by earliest
   session start.
3. Otherwise, an assignment with a started session, ordered by most recent
   session start. This covers an in-progress activity and the one-hour period
   after it ends, including when both windows are closed.

Within the first group, prefer a ready attendance window, so an activity with
both windows open exposes both options when the volunteer is assigned to more
than one of its sessions. Then prefer sessions that have started, ordered by
most recent start; if none has started, use the earliest upcoming start. Break
ties by session ID ascending. For all other ties use session ID ascending. An
attendance window is ready only when active, volunteer-mode, and within its
opening and closing times inclusive; upcoming means active, volunteer-mode, and not yet
opened. Select the earliest upcoming window for the chosen session. If several
are ready, select the one with the earliest opening time, then lowest window ID.

The selected `session_id` must belong to the returned active assignment. An
activity-wide Special Check window may make multiple assigned sessions for the
same activity candidates; the same ordering chooses one. The attendance state
must describe that selected session, so both Home options use consistent
activity/session context rather than combining independently selected results.

The cutoff controls discovery for new entry; it does not change existing
Special Check authorization or automatically terminate a scanner already open.

## Frontend

### Home

- Load the current-assignment endpoint on Home show, replacing the separate
  attendance-window discovery for this card. Handle failures as a silent
  background check, without displaying stale data from another assignment.
- Display activity and session context. Show attendance when its status is
  `ready` or `upcoming`, retaining the existing attendance countdown and route.
  Use discovery `server_time` and elapsed time for the countdown, refreshing on
  Home show, so the device clock does not decide the server's window state.
- Show the Special Check entry for the selected assignment even when its window
  is closed; indicate the window state. Its visibility must not depend on the
  attendance state. Disable Start while closed and provide a way to refresh.
- Pass both activity and session IDs to the Special Check start screen. Keep
  guards against repeated navigation and refresh data when Home is shown again.

### Start and scanner

- Provide a Special Check start screen or reusable start component. The current
  attendance shift page cannot be used unchanged because it treats an empty
  attendance-window list as an error.
- Refresh the window state close to the Start action; if the assignment changed,
  the window is closed, or the refresh fails, do not start the shift. Return to
  or refresh Home so the volunteer can retry with the current assignment. The
  scanner still handles the window closing after the check.
- On explicit Start, call `GET /sessions/{session_id}/volunteer/start`. An empty
  `active_windows` list is valid for Special Check. On success, navigate to the
  scanner with both IDs. Do not navigate after a start failure; show an error and
  allow retry. If navigation fails after a successful start, attempt to end the
  shift. If cleanup succeeds, retry begins a new shift; if it fails, show the
  uncertain state rather than automatically starting or retrying cleanup.
- When the scanner is left, attempt `POST /sessions/{session_id}/volunteer/end`
  once for the shift started by this flow. Avoid ending merely because the page
  is temporarily hidden, such as during a permission prompt or app backgrounding.
  Ensure an in-flight start or navigation cannot leave an unhandled shift when
  the user backs out. A failed cleanup must not be represented as guaranteed
  success. An interrupted app may leave a shift active on the server.
- Cleanup applies only to the selected session. Another on-shift assignment for
  the same activity is not ended and can still satisfy activity-wide Special
  Check authorization. The end API identifies a session, not a shift instance:
  a delayed end request can end a newer shift for that session. Do not schedule
  delayed automatic retries; a shift identifier is a possible follow-up.
- Use normal in-app navigation cleanup. An H5 `pagehide`/authenticated
  `fetch` with `keepalive` may improve browser-close cleanup if supported, but
  does not guarantee it. Do not rely on `sendBeacon` for the current Bearer
  authentication, and do not end on ordinary backgrounding or visibility change.
- The current start API generates a new secret every time and end invalidates
  it. The shift is shared with attendance for the same session: starting or
  ending Special Check affects an attendance QR that is already active. Make
  that consequence clear in the start flow; returning to attendance requires
  starting its shift again. No promise is made to preserve a pre-existing shift.
- Remove the duplicate Special Check entry currently present in
  `volunteer-shift.vue`; preserve its attendance flow.

## Validation

Backend tests should cover:

- No assignments; inactive assignments; cancelled sessions; excluded and allowed
  activity statuses; missing activity end; multiple eligible assignments and
  deterministic ties, including a started session and a near-future session.
- An open Special Check window without any attendance window; an open attendance
  window without Special Check; both open for the selected activity/session.
- Open-window priority over upcoming sessions, nearest upcoming selection, and
  fallback for started sessions with closed windows.
- Immediately before, exactly at, and after the activity-end-plus-one-hour
  cutoff (eligible at the boundary), including a multi-session activity and an
  open Special Check window. Test naive and aware timestamps.
- Multiple on-shift sessions: ending the selected session leaves another shift
  active and does not change the existing activity-wide authorization rule.
- A shift starts successfully with an empty attendance-window list.

Frontend tests should cover:

- Home renders Special Check without an attendance window, reflects a closed
  window, and shows both options with the same selected activity/session.
- Closed-window Start is disabled; a changed assignment or failed refresh does
  not start a shift. A window closing after refresh is handled by the scanner.
  Test server-time countdowns.
- Explicit start, empty attendance windows, errors, double taps, navigation
  failure, scanner exit, cleanup failure, and temporary page hiding.
- The scanner receives the correct activity and session IDs; the attendance
  shift page no longer contains the duplicate Special Check entry.
- Existing attendance and Special Check scanner/QR behavior remains covered.

## Acceptance criteria

- A volunteer can discover and start Special Check without an attendance window.
- Home presents at most one current assignment, selected by the rules above;
  assignments become ineligible after activity end plus one hour, using the
  same inclusive closing boundary as attendance windows.
- Attendance and Special Check options for the selected assignment are both
  accessible when available.
- Starting is explicit, and leaving the scanner attempts to end the shift.
- The existing attendance flow remains functional, with the duplicate Special
  Check entry removed from its shift page.
