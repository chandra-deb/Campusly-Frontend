# Volunteer-only attendance windows (drop static QR, reuse volunteer shift)

**Date:** 2026-10-13
**Status:** Approved (Approach A — minimal surgery)
**Repo:** cams-h5 (uni-app H5 frontend only)

## Goal

There is no such thing as a static QR window any more. Every attendance
window is a `VOLUNTEER` window, and every place a QR is shown comes from the
existing volunteer shift flow (`volunteer-shift.vue`: rotating HMAC token,
window selection, clock-drift guard, live scan feed).

The president is auto-assigned as a volunteer on each session by the backend
when the session is created, so the president can start their own shift and
show their own rotating QR. No frontend work is needed for that assignment.

## Success criteria

1. No static QR rendering path remains in the president module (no
   `qr_token` link, no `UQRCode` usage, no QR overlay in either president
   page).
2. Every window created by the UI sends `attendance_mode: 'VOLUNTEER'`.
3. Both "Show QR" buttons open the existing shift page for that session.
4. `npm run type-check` passes; manual pass in the browser confirms the flow.

## Design

### 1. `src/modules/president/pages/president-session-detail.vue`

Remove the static QR subsystem entirely:

- Delete imports: `UQRCode`, `buildStandardAttendanceLink`, `resolveQrBaseUrl`.
- Delete `QR_SIZE`, `qrModules`, `qrUrl`, `enlarged`, `publicBaseUrl()`,
  `renderQr(window)`.
- Delete the template blocks: the `.qr-card` preview and the `.qr-overlay`
  fullscreen view.
- Delete the QR-only styles: `.qr-card`, `.qr-grid`, `.qr-row`, `.qr-cell`,
  `.qr-cell-dark`, `.qr-overlay`, `.qr-overlay-card`, `.qr-grid-large`, and
  drop `qr-card` from the `.card` selector.
- `addWindow()` sends `attendance_mode: 'VOLUNTEER'` instead of
  `'STATIC_QR'`.

Add the navigation used by the "Show QR" button (label unchanged):

```ts
function goShift() {
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}` });
}
```

`APP_ROUTES` / `toPageUrl` are already imported on this page. The button's
`@click="renderQr(windowItem)"` becomes `@click="goShift"` — the window
argument is irrelevant, the shift page picks the displayable window itself.

### 2. `src/modules/president/pages/president-activity-list.vue`

Same removal, plus the mode toggle:

- Delete imports: `UQRCode`, `buildStandardAttendanceLink`,
  `resolveQrBaseUrl`.
- Delete `attendanceMode`, `qrModules`, `qrUrl`, `qrVisible`,
  `publicBaseUrl()`, `renderQr(windowItem)`.
- Delete the Mode field markup inside `.window-form` (the `.mode-field`,
  `.mode-options`, `.mode-option` blocks) so the form is Duration +
  "Create attendance window". Keep `.duration-field` styling; delete
  `.mode-field` / `.mode-options` / `.mode-option` styles.
- Delete the template's `.qr-overlay` block and the QR-only styles
  (`.qr-overlay`, `.qr-overlay-card`, `.qr-grid*`, `.qr-row`, `.qr-cell*`,
  `.qr-url`).
- `createPriorityWindow()` sends `attendance_mode: 'VOLUNTEER'`.
- The "Show QR" button navigates:

```ts
function showShiftQr() {
  if (!prioritySession.value) return;
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${prioritySession.value.id}` });
}
```

`@click="renderQr(displayedPriorityWindow)"` becomes
`@click="showShiftQr"`. It may stay `:disabled="attendanceBusy"` for
consistency with its neighbours.

### 3. `src/app/data/models/president.models.ts`

Narrow the payload type so a static window cannot be requested again:

```ts
export interface CreateAttendanceWindowPayload {
    is_live: boolean;
    duration_minutes?: number;
    opens_at?: string;
    closes_at?: string;
    attendance_mode: 'VOLUNTEER';
}
```

`AttendanceWindow.attendance_mode` stays `string | undefined` — the backend
can still return legacy rows stamped `STATIC_QR`, and the UI ignores the
field entirely (window cards show status/times only).

### 4. `src/app/core/utils/attendance-links.ts`

`buildStandardAttendanceLink()` loses its only callers; delete the function.
Keep `resolveQrBaseUrl()` and `buildVolunteerAttendanceLink()` (used by
`volunteer-shift.vue`). Keep `VOLUNTEER_ATTENDANCE_PATH`.

### 5. Session creation — no change

`president-activity-detail.vue` and `CreateSessionPayload`
(`session_date`, `start_time`, `end_time`, `location`) are untouched: the
backend already adds the creating president as a volunteer.

## Data flow after the change

President taps "Show QR" → `volunteer-shift?sessionId=N` → page calls
`startVolunteerShift(N)` (`GET /sessions/{id}/volunteer/start`) → receives
secret + student id + active windows → builds `buildVolunteerAttendanceLink`
from `volunteerToken()` every 5s → renders with `UQRCode` → students scan the
public `/a` link → scans stream back through `getVolunteerRecentScans`.

## Error handling

- If the president is not (yet) assigned as a volunteer for that session —
  e.g. sessions created before the backend auto-assign existed —
  `startVolunteerShift` rejects and `volunteer-shift.vue` already renders
  its `error` phase with the API message and a retry path. No new handling.
- Navigation itself cannot fail; no new toasts.

## Out of scope

- Volunteer management UI (assign/list/remove volunteers) — still a later
  phase per `2026-10-11-president-module-port-design.md`.
- Backend changes (auto-assign already exists; static-window endpoints stay).
- Any change to `volunteer-shift.vue` itself.
- Automated tests (deferred by prior repo decision).

## Testing

- `npm run type-check` (must pass).
- Manual, H5 dev server:
  1. President dashboard → create attendance window → payload sends
     `VOLUNTEER`; no Mode field rendered.
  2. Session detail → Add window → payload sends `VOLUNTEER`.
  3. "Show QR" from both pages lands on the shift page for the right session;
     start shift → QR rotates every 5s; tap QR enlarges.
  4. Student scans → scan appears in the feed.
  5. Grep check: no `STATIC_QR`, no `qr_token`, no `UQRCode` under
     `src/modules/president/`.
