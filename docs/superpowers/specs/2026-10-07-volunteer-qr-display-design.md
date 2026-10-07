# Volunteer QR Display (uni-app port) — Design Spec

**Date:** 2026-10-07
**Status:** Draft design, pending user review
**Path:** Architectural (brainstorming skill)
**Branch:** `feat/volunteer-qr-display`

## 1. Goal

Port the Flutter volunteer-device "distributed QR" feature to the uni-app
(H5, always opened inside the WeChat webview) so assigned volunteers can
display rotating QR codes that students scan for attendance — with better UX
than the Flutter original.

**Problem today:** the uni-app only implements the student consumer side
(`attendance-entry.vue` → `attendance-confirmation.vue` `t=v` flow). There is
no volunteer-display side at all: no shift start/end, no local token
generation, no QR rendering, no scan feed, no volunteer routes.

## 2. Scope (agreed with user)

- Volunteer-display only: start shift, rotating QR display, live scan feed,
  end shift + summary.
- Entry point: profile page (`src/modules/student/pages/home.vue`) checks
  `GET /me/volunteer-window` on load and shows a volunteer card when status
  is `ready`/`upcoming` (same pattern as the Flutter home quick action,
  `camps_app/lib/app/data/providers/volunteer_provider.dart:504`).
- Platform: H5 inside WeChat webview only. No MiniProgram, no App-Plus.
- Out of scope: president assign/remove/stats screens, activity-wide
  volunteer summary, student scan/confirm flow changes (works untouched),
  backend changes.

## 3. Approach — local HMAC port, faithful logic (Approach 1, user-approved)

Port `VolunteerTokenGenerator` to TypeScript and keep the exact Flutter
protocol so the backend contract is unchanged:

- `interval = floor(nowSec / 5)`, token rotates every **5 seconds**.
- Each QR stays scannable for **~10 seconds** (backend accepts current + 1
  previous interval).
- `payload = "{studentId}:{windowId}:{interval}"`,
  `token = hex(HMAC-SHA256(secretKey, payload))[0:16]`.
- QR encodes `base + /a?t=v&w={windowId}&v={studentId}&k={token}` (public path; `App.vue` maps `/a` to the attendance-confirmation page)
  where the `v` field is the volunteer's **student_id** (NOT the
  `assignment_id`), matching `camps_app/lib/app/data/models/volunteer_models.dart:867`.
- QR generation is fully local → works offline at venues (the property
  Approach 2, server-polled tokens, would destroy — rejected).

Rejected: Approach 2 (server-issued token, dies offline, needs new endpoint);
Approach 3 (display-only first) is folded in as the commit order below
(QR core lands before feed/polish, but all in this spec).

## 4. Design details

### 4.1 New files

| File | Purpose |
|---|---|
| `src/app/core/crypto/hmac.ts` | Pure-TS `hmacSha256Hex()` (vendored SHA-256, ~2KB, zero deps) + `volunteerToken(studentId, windowId, interval, secretKey)`. Uses `crypto.subtle` fast-path when available (H5 HTTPS in WeChat webview), pure-JS fallback otherwise. Single pure function, unit-parity-testable. |
| `src/app/data/models/volunteer.models.ts` | `VolunteerShiftInfo`, `ActiveWindow` (with `isOpen`/`isUpcoming`/`shouldDisplay` ported from `volunteer_models.dart:270`), `VolunteerQRPayload` (`toQRUrl()`/`toMarkBody()`), `VolunteerScan`, `VolunteerHomeWindowResponse` (`ready`/`upcoming`/`none`, per `volunteer_home_window_model.dart:8`), `ClockDriftInfo`, mappers. |
| `src/app/data/api/volunteer.api.ts` | `startShift(sessionId)` (`GET /sessions/{id}/volunteer/start`), `endShift(sessionId)` (`POST …/end`), `getRecentScans(sessionId, windowId, since?)` (`GET …/scans?window_id&since=`), `getMyVolunteerWindow()` (`GET /me/volunteer-window`, fail-silent). Reuses existing `request()` client. |
| `src/app/core/constants/api.constants.ts` (+) | `VOLUNTEER_ENDPOINTS` mirroring Flutter `ApiConstants` (`camps_app/lib/app/core/constants/api_constants.dart:359`). |
| `src/app/core/utils/attendance-links.ts` | `buildVolunteerAttendanceLink(windowId, volunteerId, token)`: `VITE_ATTENDANCE_PUBLIC_BASE_URL` override → `window.location.origin` fallback, targeting the public `/a` path (`?t=v&w&v&k`), which `App.vue` maps to the attendance-confirmation page. Confirmed against `App.vue` + `attendance-public-links.md` during implementation. |
| `src/modules/volunteer/pages/volunteer-shift.vue` | The screen (see 4.3). QR rendered with `qrcode` canvas component (new dep, H5-tested). Styled with existing `design-tokens.scss`. |
| `src/app/routes/app-routes.ts` + `src/pages.json` (+) | `VOLUNTEER_SHIFT` route (protected). |

### 4.2 Modified files

- `src/modules/student/pages/home.vue` (profile): on load, fire
  `getMyVolunteerWindow()` in the background; on `ready`/`upcoming` render a
  volunteer card ("Volunteer Mode — {activity} · Session {n} · Active now /
  Opens in Xm → Open QR") navigating to `VOLUNTEER_SHIFT?sessionId=`. Any
  failure hides the card silently.
- `package.json`: add `qrcode` dependency.

### 4.3 Screen states (`volunteer-shift.vue`)

1. **Pre-shift:** welcome + 3 instruction rows (hold phone for scan / rotates
   every 5s, valid ~10s / keep screen visible) + `Start Shift` button. Loading
   and inline-error variants with retry (mirrors
   `volunteer_qr_view.dart:114`).
2. **Active:** high-contrast white QR card (tap to enlarge fullscreen), window
   pill (`Window N · Active now` / `closes in Xm`), prominent **5s countdown
   ring** (`5 - (nowSec % 5)`), live check-in count header, scan feed list
   (name + university ID + `NEW` badge on latest, pull-to-refresh), `End
   Shift` action. Fullscreen QR mode for bright-venue scanning.
3. **Upcoming:** countdown card (`Shift starts in Xm`, QR hidden until open —
   mirrors `volunteer_qr_view.dart:760`), auto-transitions to Active.
4. **All-closed:** closed state + `End Shift` CTA (mirrors
   `volunteer_qr_view.dart:705`).
5. **Banners (inline, not snackbars — UX improvement over Flutter):**
   offline ("QR still works, feed paused"), clock-drift amber/red (see §5).

UX improvements over Flutter: fixed QR-top/feed-bottom layout with expand
toggle (replaces fiddly draggable split), inline status pills (replaces
intrusive snackbars), prominent countdown ring, fullscreen high-contrast
mode + "set brightness to max" hint (H5 webview cannot force brightness —
compensate), `navigator.wakeLock` with fallback (no `keepScreenOn` on H5),
corrected "every 5 seconds" copy (Flutter text wrongly says 10s,
`volunteer_qr_view.dart:231`).

### 4.4 Timers & lifecycle

- 1s `setInterval`: updates countdown; on interval roll regenerates QR +
  runs `_checkWindowStatus()` (auto-switch to next displayable window, single
  window at a time per `shouldDisplay`, `volunteer_models.dart:301`).
- 3s `setInterval`: scan-feed poll, only when online + page visible + active
  window; `since=lastTimestamp` incremental, dedupe by student+time,
  `uni.vibrateShort()` on new arrivals.
- Pause polling on `document.visibilitychange` hidden / `uni.onNetworkStatusChange`
  offline; QR rotation is local and never pauses.
- `secretKey` lives only in a component `ref` — never `localStorage`,
  never logged (per `volunteer_provider.dart:264`).
- All timers cleared on unmount; unmount with active shift attempts best-effort
  `endShift` (matches Flutter `onClose`, `volunteer_shift_controller.dart:196`).

## 5. Error handling

- `startShift`: `ALREADY_ON_SHIFT` → takeover prompt (retry = force-takeover,
  per Flutter `forceStartShift`); `403`/not-assigned → inline "not assigned"
  state + back; network → inline retry. Never toast-only.
- Active shift: poll failures silent (retry next tick); window closes
  mid-shift → auto-switch or closed state; `endShift` failure → timers stay
  stopped, retry on summary modal, secret still cleared.
- Clock drift: `|now - (serverTime + elapsed)| > 10s` → amber banner with
  "enable automatic date/time" steps; `> 60s` → red banner; QR stays visible
  (backend may reject; student sees existing `TOKEN_EXPIRED`/`CLOCK_DRIFT`
  messages on the unchanged confirm page).
- QR render: empty payload → skeleton ("Generating QR…"); `qrcode` error →
  error tile with retry (mirrors Flutter `errorStateBuilder`,
  `volunteer_qr_display.dart:98`).
- Entry card: `getMyVolunteerWindow` any failure → hide silently.

## 6. Verification

No test framework exists in this repo (`package.json` has none):

- **Crypto parity (critical):** throwaway Node script during implementation
  comparing TS `volunteerToken()` output against Dart/backend vectors for
  fixed `(secret, studentId, windowId, interval)` inputs — must match
  `hex(HMAC-SHA256(...))[0:16]` exactly, including the 5s-interval boundary.
  Script is throwaway (not shipped); vectors documented in the plan.
- `npm run type-check` (`vue-tsc --noEmit`) after each commit.
- `npm run build:h5` at the end; confirm `qrcode` compiles for H5.
- Manual pass in the WeChat webview (H5): entry card appears for assigned
  volunteer / hidden otherwise; start shift; QR rotates every 5s with
  countdown; previous QR scans OK within ~10s and rejects after; feed shows
  new check-ins with vibration; airplane-mode QR still renders; end shift →
  summary → back; drift banner by skewing device clock.

## 7. Commit plan (separate commits, in order)

1. `feat(volunteer): add HMAC token generator + volunteer models and mappers`
2. `feat(volunteer): add volunteer API client and endpoints`
3. `feat(volunteer): add attendance link builder with env base-URL override`
4. `feat(volunteer): add volunteer-shift page with rotating QR (qrcode)`
5. `feat(volunteer): add scan feed polling and shift lifecycle (end/summary)`
6. `feat(student): show volunteer entry card on profile via volunteer-window`
7. `chore: add qrcode dep / route registration` (folded where natural if trivial)

## 8. Risks

- **HMAC parity bug** (wrong string/prefix/encoding) → every QR invalid.
  Mitigated by vector parity check before any UI work.
- **QR hash-route format wrong** (student scans land on 404) → confirm
  against built H5 URL + end-to-end scan test in §6 before calling done.
- **`qrcode` H5 quirks** (canvas sizing in webview) → verify early in
  commit 4 with a static payload before wiring rotation.
- **H5 background throttling** pauses intervals when webview hidden →
  countdown/QR stale on return; mitigated by recompute-on-visibility
  (`getSecondsUntilRotation`-style recompute, as in
  `volunteer_shift_controller.dart:423`).
- **Scope creep** (president screens) → explicitly out of scope (§2); each
  gets its own spec later.
