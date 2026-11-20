# Backlog — Home "start your shift" volunteer prompt

## Status

v1 shipped intentionally simple:

- Every home visit fires one background `GET /me/volunteer/current` after the page's existing requests settle.
- A ready attendance QR and/or an open special-check window opens a large in-app popup with both actions.
- Dismissal ("Not now" or tapping an action) is stored once per assignment so a volunteer is not nagged on every `onShow`.
- No changes to the Me page, and no changes to `use-current-assignment.ts`.

The popup uses the existing design tokens in `src/styles/design-tokens.scss` (Prosperity Red theme: `$primary`, `$primary-gradient`, `$text-primary`, `$text-secondary`, `$radius-md`, `$shadow-ambient`, rpx typography tokens) so it matches the rest of the app.

## Why these are deferred

The simple flow is correct and cheap per request, but with thousands of students who are never volunteers, one request per home visit adds up. The items below reduce that load and improve the UX without changing the Me page. Ordered by value.

### 1. Negative-result cache ("quiet window") — highest

Skip the background call entirely when we recently learned the user has no assignment.

- Store a user-scoped marker (`cams.volunteer.quietUntil.<userId>`) with a TTL (~15 min) when a fresh check returns `assignment: null`.
- `checkVolunteerPrompt()` returns immediately while `Date.now() < quietUntil` — no HTTP call.
- Clear the marker whenever any fresh check finds an assignment.
- Expected effect: a non-volunteer makes ~1 request per 15 min instead of one per visit; a newly assigned volunteer is discovered within 15 min.
- Scope the key by `AuthMeResponse.id` so accounts sharing a device never inherit each other's marker.
- Consider clearing on pull-to-refresh as an explicit "check now" signal.

### 2. Shared cache / in-flight dedupe in `useCurrentAssignment`

Today every caller creates its own state and its own request. Home and Me therefore make duplicate calls when both are visited.

- Move `data`, `syncedAtMs`, `loading`, `seq` to module scope so all callers share one snapshot and one `load()`.
- Join an in-flight request instead of starting another.
- Add `load({ maxAgeMs } = {})` with default `0` so the Me page keeps its exact fresh-request behavior; Home opts into a short TTL to reuse a recent result.
- Keep the existing "latest response wins" `seq` guard.

### 3. Server-side signal (best long-term fix)

If the backend can include a cheap "has current volunteer assignment" boolean in the existing `/me/auth/me` response, the home page can gate the check with **zero extra requests** for non-volunteers. Requires an API change; coordinate with backend. This supersedes items 1 and 2.

### 4. Re-check on pull-to-refresh

v1 checks on `onShow` only. A window that opens while the user stays on Home is not seen until they leave and return. Add the background check to `refresh()` (force fresh) if product wants it.

### 5. "Upcoming" window heads-up

v1 prompts only when `attendance.status === 'ready'`. An `upcoming` window (opens in N minutes) could show a different, non-urgent card. Needs distinct copy and must not re-use the "start now" action.

### 6. Observability

Add lightweight counters for prompt shown / dismissed / action tapped per assignment to judge whether the popup actually reduces time-to-shift. No PII.

### 7. Accessibility & polish

Focus management when the modal opens, explicit `aria-label`s on the icon buttons, and a haptic tick on the primary action.

### 8. Multiple assignments / signature stability

The endpoint currently returns at most one assignment. If that changes, define which one wins. Also revisit the dismissal signature (`activityId:sessionId:windowId:specialCheckFlag`) if new window types are added.

### 9. End-to-end verification on device

Run the full flow (assign volunteer → open window → home popup → both routes) on a real H5 build and on app-plus, including the "late response after leaving page" guard.

## v1 implementation checklist

- [x] RED: tests for trigger, both actions, dismissal, failure, and stale-response guard
- [x] GREEN: background check after `Promise.allSettled` in `home.vue`
- [x] GREEN: popup markup + theme-matched styles
- [x] GREEN: action routing + once-per-assignment dismissal
- [x] Full test suite (374 passing) + type-check pass
