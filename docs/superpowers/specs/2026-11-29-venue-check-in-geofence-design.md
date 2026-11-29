# Venue Check-in Geofence — Frontend Design Spec

**Date:** 2026-11-29
**Status:** Design approved by user; pending user spec review → writing-plans
**Path:** Architectural (brainstorming skill)
**Branch:** `feat/venue-geofence` (frontend work; backend branch already exists)
**Authoritative input:** `docs/FRONTEND_SPECIAL_CHECKS_API_GUIDELINE.md`-style backend handoff guide
provided in the request (venue check-in geofence). This spec covers the frontend only.

## 1. Goal

Implement the client side of venue check-in geofencing in the uni-app H5 client
`cams-h5`, so that:

- a president/admin can define a per-session check-in zone from a single modal
  in the session editor, using campus or org-scoped venues with no map SDK;
- student and volunteer check-ins carry WGS-84 location fields so the server can
  evaluate inside/outside; and
- all five server error codes surface as human-readable messages with a
  volunteer/manual fallback.

The backend API is already implemented on `feat/venue-geofence`. No backend
changes are in scope.

## 2. Scope (agreed with user)

- Full end-to-end frontend work: president modal + venues/geofence API layer +
  types + student check-in + volunteer manual mark + error messages + manifest
  permissions + tests.
- WGS-84 coordinates only, via `uni.getLocation({ type: 'wgs84' })`. Never send
  GCJ-02 (Amap) or BD-09 (Baidu).
- No map SDK, geocoding, or place-search endpoint. "Search" means a local name
  filter over `GET /venues`; "Add new location" means capturing the phone's
  current GPS position while at the venue.
- H5 and Android APK. H5 geolocation requires HTTPS (localhost is fine in dev).
  APK needs foreground location permissions only — no background location.
- Organizers are on a phone; desktop setup is not a target.
- `/api/attendance/scan` is **out of scope**: it has no client call site (the
  scan page only parses QR text and redirects), and is documented as a legacy
  endpoint. The two live paths are `/attendance/mark` (standard + volunteer)
  and `/sessions/{id}/volunteer/windows/{window_id}/mark-manual`.
- `DELETE /venues/{id}` (deactivate) is out of the modal UX and therefore out of
  scope for this pass. `PATCH /venues/{id}` (edit) **is** in scope.
- UI copy stays hard-coded English. The `vue-i18n` dependency is unused in this
  repo; no `$t()` / `useI18n` calls are introduced.

## 3. Approach (user-approved)

**Shared modal component (Approach 3).** Add one
`src/modules/president/components/check-in-location-modal.vue`, opened with
`{ activityId, sessionId, orgId, initialGeofence, initialLocationLabel }` from a
new "Check-in location" action on each session card in
`president-activity-detail.vue`. All six UX sections live inside this single
component. The geofence `PATCH` requires a session id, so the action only appears
on saved sessions — this avoids any ordering problem for newly created sessions.

Rejected alternatives:
- *Embed in the existing session popup* — the page is already large, nested
  `up-popup`s are fragile, and a new session has no id until saved.
- *Dedicated full-screen page* — not a modal, adds route churn, diverges from
  the guide; similar to the special-checks precedent but heavier than needed.

## 4. Findings that shaped the design

1. The check-in QR token carries **no session id** (`parseAttendanceScanQuery()`
   in `src/app/core/utils/attendance-links.ts` forwards only `t`/`w`/`v`/`k`
   or `token`). `checkStudentAttendanceEligibility()` returns only
   `status`/`marked_at`/`message`. Therefore the student confirmation page
   **cannot know in advance** whether a geofence is enabled. It captures
   location opportunistically at Confirm and lets the server's error codes
   drive the UX. This also satisfies "include location fields when a zone is
   enabled" without prompting every student on every check-in (capture failure
   is non-blocking).
2. The geofence `PATCH` needs a session id → it is a separate call from session
   save, opened only from an existing session card.
3. Editing a venue does **not** move sessions that already copied its
   coordinates. After editing a venue inside the modal, saving re-PATCHes the
   geofence so the session re-copies the corrected coordinates.
4. No `uni.getLocation` usage, no `Venue`/`Geofence` types, and no Android
   location permissions exist today. This is greenfield on the client.

## 5. Data layer

### 5.1 Endpoint constants — `src/app/core/constants/api.constants.ts`

```ts
export const VENUE_ENDPOINTS = {
  LIST: '/venues',
  CREATE: '/venues',
  UPDATE: (venueId: number) => `/venues/${venueId}`,
};
export const SESSION_GEOFENCE_ENDPOINT = (activityId: number, sessionId: number) =>
  `/activities/${activityId}/sessions/${sessionId}/geofence`;
```

`API_CONFIG.BASE_URL` already includes `/api`; paths must not repeat it.
`HttpMethod` already includes `'PATCH'`.

### 5.2 Models

- **New `src/app/data/models/venue.models.ts`** — defensive mapper style of
  `special-check.models.ts` (local `asRecord`/`readString`/`readNumber`; no
  runtime `@/` imports so `.test.mjs` can load it directly):

```ts
export interface Venue {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  defaultRadiusM: number;
  orgId: number | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}
export function mapVenue(raw: unknown): Venue { /* defensive */ }
export interface CreateVenuePayload {
  name: string; latitude: number; longitude: number;
  default_radius_m: number; org_id?: number;
}
export interface UpdateVenuePayload {
  name?: string; latitude?: number; longitude?: number; default_radius_m?: number;
}
```

- **`src/app/data/models/president.models.ts`**:

```ts
export type GeofenceMode = 'OFF' | 'ADVISORY' | 'ENFORCED';
export interface SessionGeofence {
  mode: GeofenceMode;
  venueId?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  radiusM?: number | null;
}
export type ActiveGeofenceMode = Exclude<GeofenceMode, 'OFF'>;
export type SetGeofencePayload =
  | { mode: 'OFF' }
  | { mode: ActiveGeofenceMode; venue_id: number }
  | { mode: ActiveGeofenceMode; latitude: number; longitude: number; radius_m: number };
export function mapSessionGeofence(raw: unknown): SessionGeofence | null;
```

Add `geofence?: SessionGeofence | null` to `PresidentActivitySession` and map it.
Verify `org_id` is exposed on the president activity model; if absent, add it
defensively so the modal can pass the activity's `org_id` when creating a venue.

- **`src/app/data/models/activity.models.ts`**:

```ts
export interface CheckInLocation {
  latitude: number;
  longitude: number;
  accuracy_m?: number;
  location_captured_at?: string; // ISO 8601 UTC
}
```

Extend `StandardAttendanceMarkRequest` and `VolunteerAttendanceMarkRequest`
with optional `latitude?`, `longitude?`, `accuracy_m?`, `location_captured_at?`
(sent flat, matching the guide's payload shape).

### 5.3 API wrappers

- **New `src/app/data/api/venues.api.ts`** — mirror
  `special-checks.api.ts`: `listVenues()`, `createVenue(payload)`,
  `updateVenue(id, patch)`, `deactivateVenue(id)`; each uses `request()` and
  `unwrapApiPayload<unknown>()` then `mapVenue`.
- **`src/app/data/api/president.api.ts`** — add `setSessionGeofence(activityId,
  sessionId, payload)` using the existing `payload()` helper with `method: 'PATCH'`.
- **`src/app/data/api/volunteer.api.ts`** — `markManualAttendance(sessionId,
  windowId, studentNumber, location?: CheckInLocation)` spreads location into
  the request body.
- **`src/app/data/repositories/student-activities.repository.ts`** — extend
  `confirmStudentAttendanceByToken(token, location?)` and
  `confirmStudentAttendanceByVolunteer(payload, location?)` to spread location
  into the `markAttendance` body.

## 6. Shared location utility — `src/app/core/utils/check-in-location.ts`

Pure/defensive helpers, testable with a stubbed `globalThis.uni`:

- `captureCheckInLocation(): Promise<CheckInLocation | null>` — wraps
  `uni.getLocation({ type: 'wgs84' })`; resolves `null` on fail and never
  throws. Populates `accuracy_m` from `res.accuracy` and
  `location_captured_at` from `new Date().toISOString()`.
- `haversineDistanceMeters(a, b): number` — pure WGS-84 great-circle distance.
- `evaluateGeofence(center, radiusM, point, accuracyM)` →
  `{ distanceM: number; inside: boolean }` using the server rule
  `distance <= radius + min(accuracy, 30)`. This is instant feedback only; the
  server remains authoritative.
- `geofenceErrorMessage(error: unknown): string | null` — reads a `code` field
  from `ApiError.data` (falling back to `message`/`detail`) and maps:

| Code | Message |
|---|---|
| `LOCATION_REQUIRED` | "Enable location or ask a volunteer to mark you." |
| `LOCATION_INACCURATE` | "GPS signal is weak. Move outdoors or ask a volunteer." |
| `LOCATION_STALE` | "Location expired. Scan again." |
| `OUTSIDE_GEOFENCE` | "You are outside the check-in area. Move closer." (append distance/radius from `details` when present) |
| `GEOFENCE_MISCONFIGURED` | "Contact the organizer — the check-in area is not set up correctly." |

Returns `null` for unrelated errors so the existing `readApiError` path still
applies.

## 7. President modal

`src/modules/president/components/check-in-location-modal.vue`
(`<script setup lang="ts">` → `<template>` → `<style scoped lang="scss">` with
`@import '@/styles/design-tokens.scss';`). Props: `show`, `activityId`,
`sessionId`, `orgId`, `initialGeofence`, `initialLocationLabel`. Emits
`update:show`, `saved`.

One scrollable popup containing:

1. **Search** — text input filters the `GET /venues` list locally by name;
   each row shows name, owner badge (`campus` when `org_id` is null, otherwise
   the org), and default radius. Selecting a row sets the chosen venue and its
   default radius.
2. **Add new location** — name field, "Use my current location" button
   (calls `captureCheckInLocation`, displays accuracy and warns when >30 m),
   radius control, Create → `createVenue({ name, latitude, longitude,
   default_radius_m, org_id })`. `org_id` is the activity's `org_id`; admins
   creating a campus-wide venue omit it.
3. **Radius** — presets `30 m` (gate), `75 m` (building), `150 m` (stadium),
   plus custom input validated to 10–500 m.
4. **Mode** — `OFF` / `ADVISORY` / `ENFORCED` segmented control; `ADVISORY`
   shown as recommended first, with a hint to switch to `ENFORCED` after field
   testing.
5. **Test** — capture current location, compute distance to the chosen center
   with `evaluateGeofence`, show distance + inside/outside, and warn when
   accuracy >30 m asking the user to retry.
6. **Save** — build `SetGeofencePayload` from exactly one source (`venue_id`,
   raw `latitude`/`longitude`/`radius_m`, or `mode: 'OFF'`) and call
   `setSessionGeofence`; emit `saved` so the parent refreshes the session.

**Venue editing:** an Edit action on a selected venue exposes name/lat/lng/radius
inline and calls `updateVenue(id, patch)` sending only changed fields (lat/lng
always together). A visible note explains that saving after an edit re-copies
coordinates into this session.

**Entry point:** a "Check-in location" action on each session card in
`president-activity-detail.vue`, passing ids/org/geofence/label. The existing
free-text `location` field remains for display; when a venue is used the
backend sets the session's `location` label to the venue name.

## 8. Check-in flows

### 8.1 Student — `src/modules/student/pages/attendance-confirmation.vue`

- In `onConfirmAttendance()`, before the request, call
  `captureCheckInLocation()`. If it returns a fix, spread it into both
  `confirmStudentAttendanceByVolunteer(payload, location)` and
  `confirmStudentAttendanceByToken(token, location)`. If it returns `null`,
  submit without location fields — non-blocking.
- In `readApiError()`, call `geofenceErrorMessage(error)` first and return its
  result when non-null; otherwise keep current behavior. Keep existing
  "already marked" detection and success state intact.

### 8.2 Volunteer manual mark — `src/modules/volunteer/pages/volunteer-shift.vue`

- In `confirmManualMark()`, capture location opportunistically and pass it to
  `markManualAttendance(sessionId, window.id, studentNumber, location)`.
- Apply the same `geofenceErrorMessage()` mapping to its error handling.

No changes to `/attendance/scan`.

## 9. Platform config

`src/manifest.json`: add `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` to
Android permissions, and set an iOS `NSLocationWhenInUseUsageDescription` entry
if the manifest structure supports it. Foreground location only. H5 requires
HTTPS (localhost in dev); that constraint is documented here in §9, no code
change.

## 10. Testing

All tests use `node:test` + `node:assert/strict`, loaded through the existing TS
transpile harness (`npm test`).

- **New `venues.api.test.mjs`** — follow `special-checks.api.test.mjs`: inject a
  `http.request` stub, pin endpoint strings/methods/bodies, assert mapped
  results. Include `setSessionGeofence` for venue / raw / OFF payloads.
- **New `check-in-location.test.mjs`** — haversine on known coordinates, the
  `radius + min(accuracy, 30)` boundary, accuracy>30 warning path, five error
  code messages + fallback, and `captureCheckInLocation()` success/failure with
  a stubbed `uni`.
- **New `venue.models.test.mjs`** — defensive `mapVenue` / `mapSessionGeofence`
  defaults.
- **New modal SFC-harness test** (pattern:
  `src/modules/volunteer/tests/special-check-harness.mjs`) — all six sections
  render; radius validation rejects <10 and >500; mode options; save emits the
  correct payload for venue/raw/OFF.
- **Update** existing `attendance-confirmation` retry/template tests and
  volunteer manual-mark tests to assert location fields are threaded and error
  messages map correctly.
- Verification: `npm test` and `npm run type-check` must both pass.

## 11. Risks & notes

- `uni.getLocation` behavior differs across H5/APK and coordinate systems; the
  util always requests `wgs84` and never converts.
- Browser geolocation can be denied or unavailable on insecure origins; the
  non-blocking capture path plus server error messages handle it.
- The 60 s staleness rule is enforced server-side using `location_captured_at`;
  the client stamps a fresh ISO time at capture, not at submit.
- `ADVISORY` records the same evaluation but allows the check-in — the UI must
  not imply the check-in was blocked.
- Editing a venue never migrates sessions that already copied coordinates;
  the modal's save re-PATCH is the explicit correction path.

## 12. Acceptance checklist mapping

| Checklist item | Section |
|---|---|
| Modal has search, add-new, radius, mode, test, save | §7 |
| Search filters `GET /venues`, no map provider | §5.3, §7 |
| New venue uses activity `org_id` and current WGS-84 GPS | §5.2, §6, §7 |
| Radius presets + custom 10–500 m validated | §7 |
| Test shows distance and inside/outside before saving | §6, §7 |
| Check-in requests include location when zone enabled | §8 |
| All five error codes have readable messages + fallback | §6, §8 |
| `ADVISORY` offered before `ENFORCED` | §7 |
