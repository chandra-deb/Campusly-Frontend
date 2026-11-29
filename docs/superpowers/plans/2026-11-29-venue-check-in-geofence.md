# Venue Check-in Geofence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a president define a per-session check-in zone from one modal and have student/volunteer check-ins carry WGS-84 location so the server can enforce it.

**Architecture:** Add a defensive venue/geofence data layer and a shared location utility, then a single reusable president modal component opened from each session card. Student and volunteer check-in pages capture location opportunistically and share one error-code message mapper; the server remains authoritative.

**Tech Stack:** uni-app Vue 3 + TypeScript, uview-plus, `request()` HTTP wrapper, `node:test` with a TS transpile harness.

**Spec:** `docs/superpowers/specs/2026-11-29-venue-check-in-geofence-design.md`

## Global Constraints

- Coordinates are WGS-84 everywhere: `uni.getLocation({ type: 'wgs84' })`. Never send GCJ-02 or BD-09.
- No map SDK, geocoding, or place-search. Search = local name filter of `GET /venues`. Add-new = current GPS.
- `API_CONFIG.BASE_URL` already ends in `/api`; endpoint paths must not repeat `/api`.
- New venues use the activity's `org_id`; admins creating campus-wide venues omit `org_id`.
- Radius presets 30/75/150 m; custom radius validated to 10–500 m. Latitude/longitude sent together on edit.
- Modes: `OFF`, `ADVISORY`, `ENFORCED`. Offer `ADVISORY` before `ENFORCED`.
- Server rule: `distance <= radius + min(accuracy, 30)`; accuracy >100 m rejected; reading older than 60 s rejected. Client never sends an `inside` flag.
- No `/attendance/scan` work, no venue deactivate (`DELETE`) work.
- UI copy hard-coded English; `vue-i18n` is unused — no `$t()` / `useI18n`.
- SFC shape: `<script setup lang="ts">` → `<template>` → `<style scoped lang="scss">` with `@import '@/styles/design-tokens.scss';`.
- Tests use `node:test` + `node:assert/strict` through the TS transpile harness; commands end with `npm test` and `npm run type-check`.

## Review Focus

- **Location denied / insecure H5 origin:** `captureCheckInLocation()` must resolve `null` without throwing, and the check-in must still be submitted so the server can return `LOCATION_REQUIRED` — pinned in Task 3 (`returnsNullOnFailure`) and Task 7 (`submitsWithoutLocationWhenCaptureFails`).
- **Stale or inaccurate GPS:** timestamp is stamped at capture (not submit) and the accuracy buffer is capped at 30 m — pinned in Task 3 (`stampsCaptureTime`, `evaluateGeofence` accuracy case). The >30 m retry warning is pinned in Task 5 (`testSectionShowsDistanceAndAccuracyWarning`).
- **Radius boundary:** custom 10 and 500 accepted, 9 and 501 rejected; venue edit never sends lat without lng — pinned in Task 5 (`rejectsRadiusOutsideRange`, `venueEditSendsLatLngTogether`).
- **Edited venue does not migrate existing sessions:** saving after a venue edit re-PATCHes the session — pinned in Task 5 (`saveAfterVenueEditRepatchesSession`).
- **Geofence errors must win over generic messages, including `OUTSIDE_GEOFENCE` details:** pinned in Task 3 (`mapsAllFiveCodes`), Task 7 (`usesGeofenceMessage`) and Task 8 (`applyMarkErrorMapsGeofenceCode`). `ADVISORY` is offered before `ENFORCED` and never blocks client-side — pinned in Task 5 (`modeOptionsOfferAdvisoryFirst`) and Task 7 (`submitsWithoutLocationWhenCaptureFails`).

---

### Task 1: Endpoint constants and defensive models

**Files:**
- Modify: `src/app/core/constants/api.constants.ts`
- Create: `src/app/data/models/venue.models.ts`
- Modify: `src/app/data/models/president.models.ts`
- Modify: `src/app/data/models/activity.models.ts`
- Test: `src/app/data/models/venue.models.test.mjs`

**Interfaces:**
- Consumes: existing `unwrapApiPayload<T>()` from `activity.models.ts`; defensive mapper style of `special-check.models.ts`.
- Produces: `VENUE_ENDPOINTS = { LIST: '/venues', CREATE: '/venues', UPDATE: (id: number) => string }`, `SESSION_GEOFENCE_ENDPOINT(activityId: number, sessionId: number): string`; `Venue`, `mapVenue(raw: unknown): Venue`, `CreateVenuePayload`, `UpdateVenuePayload`; `GeofenceMode`, `ActiveGeofenceMode`, `SessionGeofence`, `SetGeofencePayload`, `mapSessionGeofence(raw: unknown): SessionGeofence | null`, `geofence?: SessionGeofence | null` on `PresidentActivitySession`; `CheckInLocation { latitude; longitude; accuracy_m?; location_captured_at? }` and optional flat location fields on both mark request types.

- [ ] **Step 1: Write the failing test**

```js
// src/app/data/models/venue.models.test.mjs — load .ts via ts.transpileModule,
// no runtime @/ imports in the model files (same pattern as special-check.models.test.mjs).
test('mapVenue maps camelCase and falls back defensively', () => {
  assert.deepEqual(mapVenue({ id: 7, name: 'North Field', latitude: 32.05,
    longitude: 118.05, default_radius_m: 75, org_id: 12, is_active: true }),
    { id: 7, name: 'North Field', latitude: 32.05, longitude: 118.05,
      defaultRadiusM: 75, orgId: 12, isActive: true });
  assert.deepEqual(mapVenue({}), { id: 0, name: '', latitude: 0, longitude: 0,
    defaultRadiusM: 0, orgId: null, isActive: false });
});
test('mapSessionGeofence handles OFF, venue and raw forms', () => {
  assert.deepEqual(mapSessionGeofence({ mode: 'OFF' }),
    { mode: 'OFF', venueId: null, latitude: null, longitude: null, radiusM: null });
  assert.deepEqual(mapSessionGeofence({ mode: 'ENFORCED', venue_id: 7,
    latitude: 32.05, longitude: 118.05, radius_m: 75 }),
    { mode: 'ENFORCED', venueId: 7, latitude: 32.05, longitude: 118.05, radiusM: 75 });
  assert.equal(mapSessionGeofence({ mode: 'SURPRISE' }).mode, 'OFF');
});
test('endpoint constants are pinned', () => {
  const E = constants.VENUE_ENDPOINTS;
  assert.equal(E.LIST, '/venues');
  assert.equal(E.CREATE, '/venues');
  assert.equal(E.UPDATE(7), '/venues/7');
  assert.equal(constants.SESSION_GEOFENCE_ENDPOINT(21, 9),
    '/activities/21/sessions/9/geofence');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/venue.models.test.mjs`
Expected: FAIL (module/export not found).

- [ ] **Step 3: Add the endpoint constants**

In `api.constants.ts`, export `VENUE_ENDPOINTS` and `SESSION_GEOFENCE_ENDPOINT` with the exact values in Step 1. Do not change `API_CONFIG.BASE_URL`.

- [ ] **Step 4: Create `venue.models.ts`**

Define the interfaces listed in Interfaces and `mapVenue` using local defensive helpers (`asRecord`, `readString`, `readNumber`, `readNullableNumber`, `readBool`). Keep the file free of runtime `@/` imports.

- [ ] **Step 5: Extend `president.models.ts`**

Add the geofence types and `mapSessionGeofence` (missing/unknown mode maps to `OFF` with null optional fields), add `geofence?` to `PresidentActivitySession`, and map it through `mapSession()`. Also verify the activity model exposes `org_id` needed for venue creation; if absent, add it defensively to the same model and mapper.

- [ ] **Step 6: Extend `activity.models.ts`**

Add `CheckInLocation` and optional `latitude?`, `longitude?`, `accuracy_m?`, `location_captured_at?` to `StandardAttendanceMarkRequest` and `VolunteerAttendanceMarkRequest`.

- [ ] **Step 7: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/venue.models.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/app/core/constants/api.constants.ts src/app/data/models/venue.models.ts src/app/data/models/president.models.ts src/app/data/models/activity.models.ts src/app/data/models/venue.models.test.mjs
git commit -m "feat(geofence): add venue and geofence constants and models"
```

---

### Task 2: Venue and geofence API wrappers

**Files:**
- Create: `src/app/data/api/venues.api.ts`
- Modify: `src/app/data/api/president.api.ts`
- Test: `src/app/data/api/venues.api.test.mjs`

**Interfaces:**
- Consumes: `VENUE_ENDPOINTS`, `SESSION_GEOFENCE_ENDPOINT`, `mapVenue`, `SetGeofencePayload`, `request`/`ApiError`, `unwrapApiPayload`.
- Produces: `listVenues(): Promise<Venue[]>`, `createVenue(payload: CreateVenuePayload): Promise<Venue>`, `updateVenue(id: number, patch: UpdateVenuePayload): Promise<Venue>`, `setSessionGeofence(activityId: number, sessionId: number, payload: SetGeofencePayload): Promise<unknown>`.

- [ ] **Step 1: Write the failing test**

```js
// Same injected-http harness as special-checks.api.test.mjs; stub '@/app/data/models/venue.models'
// with the real mappers and '@/app/core/constants/api.constants' with real constants.
test('venue wrappers pin url, method and body', async () => {
  response = { data: { id: 7, name: 'North Field', latitude: 32.05,
    longitude: 118.05, default_radius_m: 75, org_id: 12, is_active: true } };
  await api.listVenues();
  await api.createVenue({ name: 'North Field', latitude: 32.05, longitude: 118.05,
    default_radius_m: 75, org_id: 12 });
  await api.updateVenue(7, { name: 'North Field Gate 2' });
  await api.setSessionGeofence(21, 9, { mode: 'ADVISORY', venue_id: 7 });
  await api.setSessionGeofence(21, 9, { mode: 'ENFORCED', latitude: 32.05,
    longitude: 118.05, radius_m: 75 });
  await api.setSessionGeofence(21, 9, { mode: 'OFF' });
  assert.deepEqual(requests.map(({ url, method }) => [url, method]), [
    ['/venues', 'GET'], ['/venues', 'POST'], ['/venues/7', 'PATCH'],
    ['/activities/21/sessions/9/geofence', 'PATCH'],
    ['/activities/21/sessions/9/geofence', 'PATCH'],
    ['/activities/21/sessions/9/geofence', 'PATCH'],
  ]);
  assert.deepEqual(requests[1].data, { name: 'North Field', latitude: 32.05,
    longitude: 118.05, default_radius_m: 75, org_id: 12 });
  assert.deepEqual(requests[4].data, { mode: 'ENFORCED', latitude: 32.05,
    longitude: 118.05, radius_m: 75 });
  assert.deepEqual(requests[5].data, { mode: 'OFF' });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/api/venues.api.test.mjs`
Expected: FAIL (module not found).

- [ ] **Step 3: Create `venues.api.ts`**

Export exactly `listVenues`, `createVenue`, `updateVenue`. Each calls `request()` with the pinned URL/method, unwraps via `unwrapApiPayload`, and maps with `mapVenue`. `listVenues` handles a bare array or a `{ venues: [...] }` envelope by mapping each item.

- [ ] **Step 4: Add `setSessionGeofence` to `president.api.ts`**

Signature and return type as in Interfaces; use the existing `payload()` helper with `method: 'PATCH'` and `SESSION_GEOFENCE_ENDPOINT(activityId, sessionId)`.

- [ ] **Step 5: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/api/venues.api.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/data/api/venues.api.ts src/app/data/api/president.api.ts src/app/data/api/venues.api.test.mjs
git commit -m "feat(geofence): add venue and session geofence API wrappers"
```

---

### Task 3: Shared location utility and APK permissions

**Files:**
- Create: `src/app/core/utils/check-in-location.ts`
- Modify: `src/manifest.json`
- Test: `src/app/core/utils/check-in-location.test.mjs`

**Interfaces:**
- Consumes: `CheckInLocation` from Task 1.
- Produces: `captureCheckInLocation(): Promise<CheckInLocation | null>`, `haversineDistanceMeters(a: {latitude; longitude}, b: {latitude; longitude}): number`, `evaluateGeofence(center: {latitude; longitude}, radiusM: number, point: {latitude; longitude}, accuracyM: number): { distanceM: number; inside: boolean }`, `geofenceErrorMessage(error: unknown): string | null`.

- [ ] **Step 1: Write the failing test**

```js
// Stub globalThis.uni.getLocation with success/fail responses.
test('captureCheckInLocation returns wgs84 fields and stamps capture time', async () => {
  globalThis.uni = { getLocation: ({ type, success }) => {
    assert.equal(type, 'wgs84');
    success({ latitude: 32.05, longitude: 118.05, accuracy: 12.5 });
  } };
  const fix = await util.captureCheckInLocation();
  assert.equal(fix.latitude, 32.05);
  assert.equal(fix.longitude, 118.05);
  assert.equal(fix.accuracy_m, 12.5);
  assert.ok(!Number.isNaN(Date.parse(fix.location_captured_at)));
});
test('returnsNullOnFailure: denied permission resolves null without throwing', async () => {
  globalThis.uni = { getLocation: ({ fail }) => fail({ errMsg: 'permission denied' }) };
  assert.equal(await util.captureCheckInLocation(), null);
});
test('evaluateGeofence mirrors radius + min(accuracy, 30)', () => {
  const center = { latitude: 32.05, longitude: 118.05 };
  const point = { latitude: 32.0505, longitude: 118.05 }; // ~55.6 m north
  assert.equal(util.evaluateGeofence(center, 75, point, 12).inside, true);
  assert.equal(util.evaluateGeofence(center, 40, point, 12).inside, false);
  assert.equal(util.evaluateGeofence(center, 40, point, 40).inside, true);
});
test('mapsAllFiveCodes and falls back for unrelated errors', () => {
  const err = (code, details) => Object.assign(new Error('boom'), { data: { code, details } });
  assert.match(util.geofenceErrorMessage(err('LOCATION_REQUIRED')), /ask a volunteer/);
  assert.match(util.geofenceErrorMessage(err('LOCATION_INACCURATE')), /GPS signal is weak/);
  assert.match(util.geofenceErrorMessage(err('LOCATION_STALE')), /Location expired/);
  assert.match(util.geofenceErrorMessage(err('OUTSIDE_GEOFENCE', { distance_m: 92, radius_m: 75 })), /92.*75|75.*92/);
  assert.match(util.geofenceErrorMessage(err('GEOFENCE_MISCONFIGURED')), /Contact the organizer/);
  assert.equal(util.geofenceErrorMessage(Object.assign(new Error('boom'), { data: { code: 'OTHER' } })), null);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/utils/check-in-location.test.mjs`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `check-in-location.ts`**

`captureCheckInLocation` wraps `uni.getLocation` in a Promise; resolve `null` in `fail` and never reject. Build `location_captured_at` with `new Date().toISOString()` at capture time. `haversineDistanceMeters` uses the standard 6,371,000 m Earth radius. `evaluateGeofence` implements the exact server threshold and returns the raw distance. `geofenceErrorMessage` reads `code` from `error.data` (fall back to `message`/`detail` text only when no code), uses the exact copy from the spec §6 table, and returns `null` for unknown codes.

- [ ] **Step 4: Add Android location permissions**

In `src/manifest.json`, add `android.permission.ACCESS_FINE_LOCATION` and `android.permission.ACCESS_COARSE_LOCATION` to the existing permission list. Add the iOS `NSLocationWhenInUseUsageDescription` entry if the manifest structure supports it. No background location permission. Add to the test a text assertion that both Android permissions are present.

- [ ] **Step 5: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/utils/check-in-location.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/core/utils/check-in-location.ts src/app/core/utils/check-in-location.test.mjs src/manifest.json
git commit -m "feat(geofence): add WGS-84 location utilities and APK permissions"
```

---

### Task 4: Thread location into check-in request bodies

**Files:**
- Modify: `src/app/data/repositories/student-activities.repository.ts`
- Modify: `src/app/data/api/volunteer.api.ts`
- Test: `src/app/data/api/check-in-location-payload.test.mjs`

**Interfaces:**
- Consumes: `CheckInLocation` (Task 1), `request`/`ApiError`, `unwrapApiPayload`, `mapManualMarkResponse`.
- Produces: `confirmStudentAttendanceByToken(token: string, location?: CheckInLocation)`, `confirmStudentAttendanceByVolunteer(payload: VolunteerAttendanceMarkRequest, location?: CheckInLocation)`, `markManualAttendance(sessionId: number, windowId: number, studentNumber: string, location?: CheckInLocation)`. All send `...location` flat in the body when provided and an unchanged body when omitted.

- [ ] **Step 1: Write the failing test**

```js
// Inject a stub http.request; inject a stub activities.api so repository calls are observable.
test('check-in bodies carry location when supplied and stay flat', async () => {
  await repo.confirmStudentAttendanceByToken('tok', { latitude: 32.05,
    longitude: 118.05, accuracy_m: 12.5, location_captured_at: '2026-11-29T10:15:00Z' });
  await repo.confirmStudentAttendanceByVolunteer({ type: 'volunteer', window_id: 1,
    volunteer_id: 2, token: 'tok' }, { latitude: 32.05, longitude: 118.05 });
  await volunteer.markManualAttendance(21, 3, 'STU-1', { latitude: 32.05, longitude: 118.05 });
  await volunteer.markManualAttendance(21, 3, 'STU-1');
  assert.deepEqual(httpRequests[0].data, { token: 'tok', latitude: 32.05,
    longitude: 118.05, accuracy_m: 12.5, location_captured_at: '2026-11-29T10:15:00Z' });
  assert.deepEqual(httpRequests[1].data, { type: 'volunteer', window_id: 1,
    volunteer_id: 2, token: 'tok', latitude: 32.05, longitude: 118.05 });
  assert.deepEqual(httpRequests[2].data, { student_number: 'STU-1',
    latitude: 32.05, longitude: 118.05 });
  assert.deepEqual(httpRequests[3].data, { student_number: 'STU-1' });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/api/check-in-location-payload.test.mjs`
Expected: FAIL (unexpected argument / body mismatch).

- [ ] **Step 3: Extend the repository signatures**

Add the optional `location?: CheckInLocation` parameter to both functions and spread it into the object passed to `markAttendance` (`{ token, ...location }` and `{ ...payload, ...location }`). Omission must produce the previous body exactly.

- [ ] **Step 4: Extend `markManualAttendance`**

Add the optional fourth parameter and spread it into the `data` body alongside `student_number`.

- [ ] **Step 5: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/api/check-in-location-payload.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/data/repositories/student-activities.repository.ts src/app/data/api/volunteer.api.ts src/app/data/api/check-in-location-payload.test.mjs
git commit -m "feat(geofence): attach optional location to check-in request bodies"
```

---

### Task 5: President check-in location modal

**Files:**
- Create: `src/modules/president/components/check-in-location-modal.vue`
- Test: `src/modules/president/tests/check-in-location-modal.test.mjs`

**Interfaces:**
- Consumes: `listVenues`, `createVenue`, `updateVenue`, `setSessionGeofence`, `captureCheckInLocation`, `evaluateGeofence`, `Venue`, `SetGeofencePayload`, `SessionGeofence`.
- Produces: component `check-in-location-modal` with props `{ show: boolean; activityId: number; sessionId: number; orgId: number | null; initialGeofence?: SessionGeofence | null; initialLocationLabel?: string }` and emits `update:show`, `saved`.

- [ ] **Step 1: Write the failing test**

Use the SFC harness from `src/modules/volunteer/tests/special-check-harness.mjs` (parse/compile `.vue`, real Vue refs, stub `up-*` components, `fire`/`html()` helpers). Stub venues API, geofence API and `check-in-location` util.

```js
test('renders all six sections and validates custom radius', async () => {
  const page = await mountModal({ show: true });
  for (const label of ['Search', 'Add new location', 'Radius', 'Mode', 'Test', 'Save']) {
    assert.match(page.html(), new RegExp(label));
  }
  page.setCustomRadius('9');
  assert.match(page.html(), /10\s*[–-]\s*500/);
  page.setCustomRadius('501');
  assert.match(page.html(), /10\s*[–-]\s*500/);
  assert.equal(page.canSave(), false);
  for (const preset of [30, 75, 150]) assert.ok(page.hasRadiusPreset(preset));
});
test('searchFiltersVenuesByNameWithoutAnyMapProvider', async () => {
  venueApi.listImpl = () => Promise.resolve([
    { id: 7, name: 'North Field', latitude: 32.05, longitude: 118.05,
      defaultRadiusM: 75, orgId: 12, isActive: true },
    { id: 8, name: 'South Hall', latitude: 32.01, longitude: 118.01,
      defaultRadiusM: 30, orgId: null, isActive: true },
  ]);
  const page = await mountModal({ show: true, orgId: 12 });
  page.setSearch('north');
  assert.match(page.html(), /North Field/);
  assert.doesNotMatch(page.html(), /South Hall/);
  assert.match(page.html(), /campus/); // owner badge for org_id null
});
test('newVenueUsesActivityOrgIdAndCurrentFix', async () => {
  const page = await mountModal({ show: true, orgId: 12 });
  await page.useCurrentLocation();
  await page.createVenue('West Court');
  assert.deepEqual(venueApi.createVenueCalls[0][0], { name: 'West Court',
    latitude: 32.05, longitude: 118.05, default_radius_m: 75, org_id: 12 });
});
test('modeOptionsOfferAdvisoryFirst', async () => {
  const page = await mountModal({ show: true });
  assert.deepEqual(page.modeOptions(), ['OFF', 'ADVISORY', 'ENFORCED']);
  assert.match(page.html(), /recommended/);
});
test('testSectionShowsDistanceAndAccuracyWarning', async () => {
  locationUtil.captureImpl = () => Promise.resolve({ latitude: 32.0505,
    longitude: 118.05, accuracy_m: 45, location_captured_at: '2026-11-29T10:15:00Z' });
  const page = await mountModal({ show: true });
  await page.selectVenue(7);
  await page.runTest();
  assert.match(page.html(), /m\b/);
  assert.match(page.html(), /Inside|Outside/);
  assert.match(page.html(), /accuracy/i); // warns above 30 m and asks to retry
});
test('venueEditSendsLatLngTogether', async () => {
  const page = await mountModal({ show: true, initialGeofence: { mode: 'OFF' } });
  await page.editVenue({ latitude: 32.051 }); // lng omitted
  assert.equal(venueApi.updateVenueCalls.length, 0); // invalid, blocked
  await page.editVenue({ name: 'North Field Gate 2', latitude: 32.051, longitude: 118.05 });
  assert.deepEqual(venueApi.updateVenueCalls[0][1],
    { name: 'North Field Gate 2', latitude: 32.051, longitude: 118.05 });
});
test('saveAfterVenueEditRepatchesSession', async () => {
  const page = await mountModal({ show: true, initialGeofence: { mode: 'OFF' } });
  await page.selectVenue(7);
  await page.editVenue({ name: 'North Field Gate 2', latitude: 32.051, longitude: 118.05 });
  await page.save();
  assert.deepEqual(venueApi.updateVenueCalls[0],
    [7, { name: 'North Field Gate 2', latitude: 32.051, longitude: 118.05 }]);
  assert.deepEqual(geofenceApi.setSessionGeofenceCalls[0][2], { mode: 'ADVISORY', venue_id: 7 });
  assert.equal(page.savedEmitted, 1);
});
test('raw coordinates and OFF produce the correct payloads', async () => {
  const page = await mountModal({ show: true });
  await page.useCurrentLocation();
  await page.setMode('ENFORCED');
  await page.save();
  assert.equal(geofenceApi.setSessionGeofenceCalls.at(-1)[2].mode, 'ENFORCED');
  assert.ok(geofenceApi.setSessionGeofenceCalls.at(-1)[2].latitude !== undefined);
  await page.setMode('OFF');
  await page.save();
  assert.deepEqual(geofenceApi.setSessionGeofenceCalls.at(-1)[2], { mode: 'OFF' });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/president/tests/check-in-location-modal.test.mjs`
Expected: FAIL (component file not found).

- [ ] **Step 3: Implement modal state and search/add sections**

Create the component with the props/emits above. On `show` becoming true, call `listVenues()` and keep a local `searchQuery` ref; `filteredVenues` is a name-only case-insensitive filter. Add-new fields: `newVenueName`, `newVenueFix`, `newVenueRadius`; "Use my current location" calls `captureCheckInLocation()` and shows accuracy with a >30 m warning; Create calls `createVenue({ name, latitude, longitude, default_radius_m, org_id: props.orgId ?? undefined })` and appends the result to the local list.

- [ ] **Step 4: Implement radius, mode and test sections**

Radius state `radiusM` with presets 30/75/150 and a custom input validated to 10–500 (block save and show the range hint outside it). Mode state defaults from `initialGeofence?.mode ?? 'ADVISORY'` and renders OFF/ADVISORY/ENFORCED with an ADVISORY-recommended hint. Test section calls `captureCheckInLocation()` and `evaluateGeofence()` against the selected venue (or current fix) and displays distance, inside/outside, and an accuracy >30 m retry warning.

- [ ] **Step 5: Implement save and venue editing**

Build exactly one `SetGeofencePayload` from the selected source (`{ mode, venue_id }`, `{ mode, latitude, longitude, radius_m }`, or `{ mode: 'OFF' }`) and call `setSessionGeofence(props.activityId, props.sessionId, payload)`, then emit `saved` and close. Editing a selected venue submits changed fields only through `updateVenue`, always sending lat/lng together, and shows a note that saving re-copies coordinates into this session.

- [ ] **Step 6: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/president/tests/check-in-location-modal.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/modules/president/components/check-in-location-modal.vue src/modules/president/tests/check-in-location-modal.test.mjs
git commit -m "feat(geofence): add president check-in location modal"
```

---

### Task 6: President page entry point

**Files:**
- Modify: `src/modules/president/pages/president-activity-detail.vue`
- Test: `src/modules/president/tests/check-in-location-entry.test.mjs`

**Interfaces:**
- Consumes: `check-in-location-modal` component (Task 5), `PresidentActivitySession.geofence`, activity `org_id`.
- Produces: a "Check-in location" action on each session card that opens the modal with `activityId`, `sessionId`, `orgId`, `initialGeofence`, `initialLocationLabel`; a `saved` handler that calls `refresh()`.

- [ ] **Step 1: Write the failing test**

Use the lightweight SFC-text assertion pattern of `src/modules/president/tests/walk-in-president-screens.test.mjs`:

```js
test('session card exposes the geofence modal with required props', () => {
  const sfc = readFileSync(new URL('../pages/president-activity-detail.vue', import.meta.url), 'utf8');
  assert.match(sfc, /Check-in location/);
  assert.match(sfc, /check-in-location-modal/);
  for (const prop of [':activity-id="id"', ':session-id=', ':org-id=', ':initial-geofence=', '@saved=']) {
    assert.ok(sfc.includes(prop), `missing ${prop}`);
  }
  assert.match(sfc, /await refresh\(\)/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/president/tests/check-in-location-entry.test.mjs`
Expected: FAIL (action string absent).

- [ ] **Step 3: Wire the modal into the page**

Add state refs (`geofenceTarget`, `showGeofenceModal`), import the component, add the action to each session card, and render the modal with the props from Interfaces. On `saved`, close and `await refresh()` so the copied coordinates/location label update. Do not change the existing free-text `location` field or `save()` flow.

- [ ] **Step 4: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/president/tests/check-in-location-entry.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/modules/president/pages/president-activity-detail.vue src/modules/president/tests/check-in-location-entry.test.mjs
git commit -m "feat(geofence): open check-in location modal from session cards"
```

---

### Task 7: Student check-in location capture and messages

**Files:**
- Modify: `src/modules/student/pages/attendance-confirmation.vue`
- Test: `src/modules/student/tests/attendance-confirmation-geofence.test.mjs`

**Interfaces:**
- Consumes: `captureCheckInLocation`, `geofenceErrorMessage`, `confirmStudentAttendanceByToken(token, location?)`, `confirmStudentAttendanceByVolunteer(payload, location?)`.
- Produces: no new exports; existing `onConfirmAttendance` captures and attaches location, and `readApiError` prefers geofence messages.

- [ ] **Step 1: Write the failing test**

Use the SFC harness to load the page with stubbed `uni.getLocation`, stubbed repository and an injected failing API error.

```js
test('attaches captured location to both mark paths', async () => {
  const page = await mountConfirmation({ query: { token: 'tok' } });
  await page.confirm();
  assert.deepEqual(repo.tokenCalls.at(-1)[1], { latitude: 32.05,
    longitude: 118.05, accuracy_m: 12.5, location_captured_at: '2026-11-29T10:15:00Z' });
});
test('submitsWithoutLocationWhenCaptureFails', async () => {
  uni.getLocation = ({ fail }) => fail({ errMsg: 'denied' });
  const page = await mountConfirmation({ query: { token: 'tok' } });
  await page.confirm();
  assert.equal(repo.tokenCalls.at(-1)[1], undefined);
});
test('usesGeofenceMessage', async () => {
  repo.tokenImpl = () => Promise.reject(Object.assign(new Error('boom'),
    { data: { code: 'OUTSIDE_GEOFENCE', details: { distance_m: 92, radius_m: 75 } } }));
  const page = await mountConfirmation({ query: { token: 'tok' } });
  await page.confirm();
  assert.match(page.html(), /outside the check-in area/);
  assert.match(page.html(), /92/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/student/tests/attendance-confirmation-geofence.test.mjs`
Expected: FAIL (location not attached / message not shown).

- [ ] **Step 3: Capture location on Confirm**

At the start of `onConfirmAttendance()` (after the `ready` check), call `captureCheckInLocation()` once, store the result locally, and spread it into both `confirmStudentAttendanceByVolunteer(payload, fix ?? undefined)` and `confirmStudentAttendanceByToken(token, fix ?? undefined)`. A `null` fix means no extra fields. Do not block submission on capture failure.

- [ ] **Step 4: Prefer geofence error messages**

In `readApiError()`, call `geofenceErrorMessage(error)` first; return its result when non-null. Keep `isAlreadyMarkedAttendanceError` detection and the success state unchanged. When `OUTSIDE_GEOFENCE` details contain `distance_m`/`radius_m`, append them to the displayed message.

- [ ] **Step 5: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/student/tests/attendance-confirmation-geofence.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/student/pages/attendance-confirmation.vue src/modules/student/tests/attendance-confirmation-geofence.test.mjs
git commit -m "feat(geofence): capture location on student check-in"
```

---

### Task 8: Volunteer manual mark location capture

**Files:**
- Modify: `src/modules/volunteer/pages/volunteer-shift.vue`
- Test: `src/modules/volunteer/tests/volunteer-shift-geofence.test.mjs`

**Interfaces:**
- Consumes: `captureCheckInLocation`, `geofenceErrorMessage`, `markManualAttendance(sessionId, windowId, studentNumber, location?)`, existing `readErrorCode`/`readErrorMessage` helpers in `volunteer-shift.vue`.
- Produces: no new exports; `confirmManualMark` attaches location and `applyMarkError` maps geofence codes.

- [ ] **Step 1: Write the failing test**

Use the SFC harness pattern from `src/modules/volunteer/tests/use-current-assignment.test.mjs`, stubbing `volunteer.api` and `uni.getLocation`.

```js
test('manual mark passes captured location', async () => {
  const page = await mountShift();
  await page.selectStudent({ universityId: 'STU-1' });
  await page.confirmManualMark();
  assert.deepEqual(volunteerApi.markManualCalls.at(-1)[3],
    { latitude: 32.05, longitude: 118.05, accuracy_m: 12.5,
      location_captured_at: '2026-11-29T10:15:00Z' });
});
test('applyMarkErrorMapsGeofenceCode', async () => {
  const page = await mountShift();
  page.applyMarkError(Object.assign(new Error('boom'), { data: { code: 'LOCATION_STALE' } }));
  assert.match(page.html(), /Location expired/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/volunteer-shift-geofence.test.mjs`
Expected: FAIL (location argument missing / message not mapped).

- [ ] **Step 3: Capture and pass location**

In `confirmManualMark()`, call `captureCheckInLocation()` after the guard checks and pass the result as the fourth argument to `markManualAttendance(sessionId.value, window.id, student.universityId, fix ?? undefined)`. Capture failure must not block the mark.

- [ ] **Step 4: Map geofence error codes**

In `applyMarkError()`, check `geofenceErrorMessage(error)` before the existing `readErrorCode()` branches; when it returns a message, assign it to `markError.value` (after any window-predicate resync still runs) and return. Preserve `ALREADY_MARKED` and window-error behavior.

- [ ] **Step 5: Run tests and type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/volunteer-shift-geofence.test.mjs && npm run type-check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/modules/volunteer/pages/volunteer-shift.vue src/modules/volunteer/tests/volunteer-shift-geofence.test.mjs
git commit -m "feat(geofence): capture location on volunteer manual mark"
```

---

### Final verification

- [ ] Run the full suite: `npm test`
- [ ] Run the type check: `npm run type-check`
- [ ] Confirm no `/attendance/scan`, no venue `DELETE`, and no i18n calls were introduced: `grep -R "attendance/scan\|deactivateVenue\|\\$t(" src --include='*.ts' --include='*.vue'`
- [ ] Review the branch diff against the spec's acceptance checklist table before handing off.
