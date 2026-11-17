# Current Volunteer Assignment — Frontend Entry Point Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Special Check discoverable and startable from Home without an attendance window, using one current-assignment discovery and a dedicated start page, while leaving the working scanner untouched.

**Architecture:** A defensive mapper + silent loader turn `GET /me/volunteer/current` into one reactive assignment snapshot. Home renders both options from that single snapshot and navigates to a new start page; the start page re-checks the window, explicitly starts the shift, and opens the existing scanner with both IDs. The scanner and `/me/volunteer-window` code are unchanged.

**Tech Stack:** uni-app (Vue 3 `<script setup>` + uView Plus), TypeScript, Node `node:test` with the in-repo SFC harness `src/modules/volunteer/tests/special-check-harness.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-18-current-volunteer-assignment-frontend-design.md`

## Global Constraints

- Do **not** modify `src/modules/volunteer/pages/special-check-scan.vue` in any task. Its camera/QR/manual/status behavior is already working and its tests must remain green unchanged.
- Do **not** delete or change `/me/volunteer-window`, its API wrapper, its model, or its predicates. It simply becomes unused by Home; migration is a later pass.
- Backend payload names come from the spec's example: `server_time`, `assignment`, `activity_id`, `activity_title`, `org_name`, `session_id`, `session_number`, `activity_ends_at`, `attendance.status`, `attendance.window.{id,starts_at,ends_at}`, `special_check.window_open`.
- `server_time` may arrive as an ISO string **or** Unix seconds; normalize to ISO in the mapper. `currentServerNowMs` uses server time + locally measured elapsed time, never `Date.now()` alone.
- Discovery failures are silent: empty snapshot (`{ serverTime: null, assignment: null }`), no toast, and never stale data from a previous assignment.
- Treat `ALREADY_ON_SHIFT` as a successful start. No delayed auto-retries of shift cleanup; at most one best-effort `endVolunteerShift` per started shift.
- Exact user-visible copy: "Active now", "Opens in {N}m", "Opens in under a minute", "Show attendance QR", "Special Check", "Window open", "Window closed", "Refresh", "Start shift", "Back", "Volunteer duty", "Starting a Special Check also controls the attendance QR for this session. Returning to attendance requires starting its shift again.", "Your current assignment is no longer available. Return to Home and retry.", "The Special Check window is closed. Ask the president to open it, then refresh.", "Could not open the scanner. Your shift was ended; please try again.", "The scanner could not be opened and we could not confirm your shift was ended. Check with an organizer before starting again."

## Review Focus

1. `server_time` arrives as Unix seconds instead of ISO → mapper normalizes it; pinned by the mapper test in Task 2.
2. `assignment: null` with a valid `server_time` → Home hides the card and never renders a half-populated option; pinned by the Home "no attendance window" and "no assignment" tests in Task 4.
3. Attendance status `none` while `special_check.window_open === true` → Special Check entry still visible and enabled; pinned by the Home "no attendance window" test in Task 4.
4. Assignment identity changes between Home and the start page (different `activityId`/`sessionId`, or assignment becomes null) → start is blocked; pinned by the start-page "changed assignment" and "failed refresh" tests in Task 5.
5. Start succeeds but navigation fails, or the user backs out while start is in flight → exactly one best-effort end for that session, no auto-retry; pinned by the start-page navigation-failure and back-out tests in Task 5.

---

### Task 0: Baseline test environment

**Files:**
- No source changes. Creates an untracked baseline note in `/tmp` only.

- [ ] **Step 1: Install dependencies and capture the current test result**

Run:
```bash
cd <repo root>
npm ci            # if this fails on the sheetjs tarball, use: npm install
npm test > /tmp/cams-test-baseline.txt 2>&1 || true
grep -E '^ℹ (pass|fail)|^✖ failing tests:' /tmp/cams-test-baseline.txt | head -20
```
Expected: dependencies install; the suite runs but many files fail before any edits (missing `node_modules` was the observed state). Record the list of failing files from the `✖ failing tests:` section. This is the baseline that later tasks must not regress. No commit.

---

### Task 1: Remove the duplicate Special Check entry from the attendance shift page

**Files:**
- Modify: `src/modules/volunteer/pages/volunteer-shift.vue` (`openSpecialCheck` function, `special-check-card` template block, its styles including the desktop media-query rule, and the `APP_ROUTES` / `toPageUrl` imports if they become unused).

**Interfaces:**
- Consumes: nothing.
- Produces: nothing. Home's `openVolunteerShift` still routes to `VOLUNTEER_SHIFT?sessionId=...` and that page's attendance flow is unchanged.

- [ ] **Step 1: Confirm the existing failing assertion**

Run:
```bash
npm test 2>&1 | grep -A2 "Special Check entry lives on Home"
```
Expected: the assertion `assert.doesNotMatch(shift, /Special Check|VOLUNTEER_SPECIAL_CHECK_SCAN/)` currently fails because `volunteer-shift.vue` still contains the entry (script + template + styles).

- [ ] **Step 2: Remove the entry**

Delete `openSpecialCheck()` (including its `shiftInfo.value?.activityId` guard — that field does not exist on `VolunteerShiftInfo`), the `special-check-card` template block, the `.special-check-card` / `.special-check-copy` / `.special-check-title` / `.special-check-sub` / `.special-check-arrow` styles, the desktop `.special-check-card` rule, and the `APP_ROUTES` / `toPageUrl` imports only if nothing else uses them. Leave every other line of the attendance flow untouched.

- [ ] **Step 3: Verify the single assertion passes**

Run:
```bash
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/special-check-entry.test.mjs 2>&1 | grep -E 'lives on Home|pass |fail '
```
Expected: the "lives on Home, not on the shift QR page" test passes. The other tests in that file may still fail — they are rewritten in Task 4.

- [ ] **Step 4: Commit**

```bash
git add src/modules/volunteer/pages/volunteer-shift.vue
git commit -m "fix(volunteer): remove duplicate Special Check entry from shift page"
```

---

### Task 2: Current-assignment model, mapper, and pure helpers

**Files:**
- Create: `src/app/data/models/volunteer-current-assignment.models.ts`
- Create: `src/app/data/models/volunteer-current-assignment.models.test.mjs`

**Interfaces:**
- Consumes: nothing (this file is self-contained — implement local `asRecord` / `readNumber` / `readString` helpers rather than importing from `volunteer.models.ts`, so the `.mjs` test can import it directly).
- Produces:
```ts
export type CurrentAttendanceStatus = 'ready' | 'upcoming' | 'none';
export interface CurrentAssignmentWindow { id: number; startsAt: string; endsAt: string; }
export interface CurrentAssignmentAttendance { status: CurrentAttendanceStatus; window: CurrentAssignmentWindow | null; }
export interface CurrentAssignment {
  activityId: number; activityTitle: string; orgName: string;
  sessionId: number; sessionNumber: number; activityEndsAt: string | null;
  attendance: CurrentAssignmentAttendance; specialCheckWindowOpen: boolean;
}
export interface CurrentVolunteerAssignmentResponse {
  serverTime: string | null; assignment: CurrentAssignment | null;
}
export function mapCurrentVolunteerAssignmentResponse(raw: unknown): CurrentVolunteerAssignmentResponse;
export function currentServerNowMs(
  response: CurrentVolunteerAssignmentResponse | null, syncedAtMs: number, nowMs?: number
): number;
export function hasCurrentAttendanceWindow(assignment: CurrentAssignment | null): boolean;
export function currentAssignmentIdentity(assignment: CurrentAssignment): string;
```

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapCurrentVolunteerAssignmentResponse as map,
  currentServerNowMs,
  hasCurrentAttendanceWindow,
  currentAssignmentIdentity,
} from './volunteer-current-assignment.models.ts';

const payload = (over = {}) => ({
  server_time: '2026-11-17T10:00:00Z',
  assignment: {
    activity_id: 789, activity_title: 'Hackathon', org_name: 'Green Club',
    session_id: 12, session_number: 1, activity_ends_at: '2026-11-17T12:00:00Z',
    attendance: {
      status: 'ready',
      window: { id: 45, starts_at: '2026-11-17T09:55:00Z', ends_at: '2026-11-17T10:30:00Z' },
    },
    special_check: { window_open: true },
  },
  ...over,
});

test('maps a full payload and normalizes window/context fields', () => {
  const r = map(payload());
  assert.equal(r.assignment.activityId, 789);
  assert.equal(r.assignment.sessionId, 12);
  assert.equal(r.assignment.attendance.status, 'ready');
  assert.equal(r.assignment.attendance.window.id, 45);
  assert.equal(r.assignment.specialCheckWindowOpen, true);
  assert.equal(currentAssignmentIdentity(r.assignment), '789:12');
  assert.equal(hasCurrentAttendanceWindow(r.assignment), true);
});

test('server_time as Unix seconds is normalized, and a bare { data } envelope is unwrapped', () => {
  const r = map({ data: { ...payload(), server_time: 1763378400 } });
  assert.equal(r.serverTime, new Date(1763378400 * 1000).toISOString());
});

test('null assignment keeps server_time; malformed ids and unknown status fail closed', () => {
  const none = map({ server_time: '2026-11-17T10:00:00Z', assignment: null });
  assert.equal(none.assignment, null);
  assert.equal(none.serverTime, '2026-11-17T10:00:00Z');
  const bad = map({ ...payload(), assignment: { ...payload().assignment, session_id: 0,
    attendance: { status: 'weird', window: null } } });
  assert.equal(bad.assignment, null);
  const noWindow = map({ ...payload(), assignment: { ...payload().assignment,
    attendance: { status: 'none', window: { id: 9, starts_at: 'x', ends_at: 'y' } } } });
  assert.equal(noWindow.assignment.attendance.window, null);
  assert.equal(hasCurrentAttendanceWindow(noWindow.assignment), false);
});

test('currentServerNowMs uses server time plus local elapsed, and falls back when unavailable', () => {
  const r = map(payload());
  const syncedAt = 1_000_000;
  assert.equal(currentServerNowMs(r, syncedAt, syncedAt + 60_000),
    Date.parse(r.serverTime) + 60_000);
  assert.equal(currentServerNowMs(null, syncedAt, 42), 42);
  assert.equal(currentServerNowMs({ serverTime: null, assignment: null }, syncedAt, 42), 42);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/volunteer-current-assignment.models.test.mjs`
Expected: FAIL — module file does not exist yet.

- [ ] **Step 3: Implement the model file**

Implement every signature in the Interfaces block. Rules:
- Unwrap a top-level `data` / `result` / `item` envelope into the source object.
- `serverTime`: number → `new Date(n * 1000).toISOString()`; string → keep it if `Date.parse` is finite, else `null`.
- `assignment`: `null` unless source is an object with positive finite `activity_id` **and** `session_id`.
- `status`: only `'ready'` / `'upcoming'` survive; anything else becomes `'none'`. For `'none'`, `window` is `null`.
- `window`: `null` unless an object with readable `id`, `starts_at`, `ends_at`.
- `specialCheckWindowOpen`: strictly `source.special_check.window_open === true`.
- Strings default to `''` (title defaults to `'Activity'`), nullable strings default to `null`; `readNumber` tolerates numeric strings and falls back to `0`.
- `currentServerNowMs`: when `response?.serverTime` parses and `syncedAtMs > 0`, return `Date.parse(serverTime) + (nowMs - syncedAtMs)`; otherwise return `nowMs`.
- `currentAssignmentIdentity`: `` `${a.activityId}:${a.sessionId}` ``.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/volunteer-current-assignment.models.test.mjs`
Expected: PASS (all four tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/data/models/volunteer-current-assignment.models.ts src/app/data/models/volunteer-current-assignment.models.test.mjs
git commit -m "feat(volunteer): add current-assignment model and defensive mapper"
```

---

### Task 3: Endpoint constant, API wrapper, and silent loader composable

**Files:**
- Modify: `src/app/core/constants/api.constants.ts` (`VOLUNTEER_ENDPOINTS`)
- Modify: `src/app/data/api/volunteer.api.ts` (add one export; leave all existing exports untouched)
- Create: `src/modules/volunteer/composables/use-current-assignment.ts`
- Create: `src/modules/volunteer/tests/use-current-assignment.test.mjs`

**Interfaces:**
- Consumes: `mapCurrentVolunteerAssignmentResponse`, `CurrentVolunteerAssignmentResponse` from Task 2.
- Produces:
```ts
// constants
MY_CURRENT_ASSIGNMENT: '/me/volunteer/current'
// api
export async function getMyCurrentVolunteerAssignment(): Promise<CurrentVolunteerAssignmentResponse>;
// composable
export interface CurrentAssignmentState {
  data: import('vue').Ref<CurrentVolunteerAssignmentResponse>;
  syncedAtMs: import('vue').Ref<number>;
  loading: import('vue').Ref<boolean>;
  load: () => Promise<CurrentVolunteerAssignmentResponse>;
}
export function useCurrentAssignment(): CurrentAssignmentState;
```

- [ ] **Step 1: Write the failing test**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, flush } from './special-check-harness.mjs';
import { VOLUNTEER_ENDPOINTS } from '../../../app/core/constants/api.constants.ts';

const empty = (serverTime = '2026-11-17T10:00:00Z') => ({ serverTime, assignment: null });

test('endpoint constant is the discovery route', () => {
  assert.equal(VOLUNTEER_ENDPOINTS.MY_CURRENT_ASSIGNMENT, '/me/volunteer/current');
});

test('loader replaces the snapshot on success and fails silently with an empty snapshot', async () => {
  let response = empty();
  let fail = false;
  const toasts = [];
  const h = pageHarness('src/modules/student/pages/home.vue', {
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: async () => { if (fail) throw new Error('offline'); return response; },
    },
    '@/app/store/auth.store': { useAuthStore: () => ({ user: { value: null }, logout() {} }) },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
    '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
    uni: { showToast: (o) => toasts.push(o.title) },
  });
  const { useCurrentAssignment } = h.load('src/modules/volunteer/composables/use-current-assignment.ts');
  const s = useCurrentAssignment();
  await s.load();
  assert.equal(s.data.value.serverTime, '2026-11-17T10:00:00Z');
  assert.ok(s.syncedAtMs.value > 0);
  response = { serverTime: '2026-11-17T11:00:00Z', assignment: {
    activityId: 1, sessionId: 2, activityTitle: 'A', orgName: '', sessionNumber: 1,
    activityEndsAt: null, attendance: { status: 'none', window: null }, specialCheckWindowOpen: false,
  } };
  await s.load();
  assert.equal(s.data.value.serverTime, '2026-11-17T11:00:00Z');
  assert.equal(s.data.value.assignment.activityId, 1);
  fail = true;
  await s.load();
  assert.equal(s.data.value.assignment, null);
  assert.equal(s.data.value.serverTime, null);
  assert.deepEqual(toasts, []);
  assert.equal(s.loading.value, false);
  await flush();
});
```
The mock returns the **mapped** shape (`serverTime`, `assignment.activityId`) because `getMyCurrentVolunteerAssignment` is the API wrapper's contract; raw snake_case payloads are only tested against the mapper in Task 2.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/use-current-assignment.test.mjs`
Expected: FAIL — endpoint constant / composable missing.

- [ ] **Step 3: Implement the three production changes**

- Add `MY_CURRENT_ASSIGNMENT: '/me/volunteer/current'` to `VOLUNTEER_ENDPOINTS` in `api.constants.ts`.
- Add `getMyCurrentVolunteerAssignment()` to `volunteer.api.ts`: one `request<unknown>({ url: VOLUNTEER_ENDPOINTS.MY_CURRENT_ASSIGNMENT, method: 'GET' })`, pass `unwrapApiPayload<unknown>(response)` to `mapCurrentVolunteerAssignmentResponse`, return the result. Import the new types/mapper.
- Implement `useCurrentAssignment()` exactly as specified in the Interfaces block. `data` starts as `{ serverTime: null, assignment: null }`; `syncedAtMs` starts at `0`; `loading` starts `false`. `load()` increments a local sequence counter, sets `loading`, awaits `getMyCurrentVolunteerAssignment()`, and on success assigns `data` and sets `syncedAtMs = Date.now()`; on **any** error assigns the empty snapshot and `syncedAtMs = 0`; a stale sequence never writes state; `finally` clears `loading` only for the current sequence. No toast, no lifecycle hooks, no navigation.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/use-current-assignment.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/core/constants/api.constants.ts src/app/data/api/volunteer.api.ts src/modules/volunteer/composables/use-current-assignment.ts src/modules/volunteer/tests/use-current-assignment.test.mjs
git commit -m "feat(volunteer): wire current-assignment endpoint and silent loader"
```

---

### Task 4: Home renders the one current assignment and routes to the start page

**Files:**
- Modify: `src/modules/student/pages/home.vue`
- Modify/rewrite: `src/modules/volunteer/tests/special-check-entry.test.mjs`

**Interfaces:**
- Consumes: `useCurrentAssignment()` (Task 3), `currentServerNowMs`, `hasCurrentAttendanceWindow` (Task 2), `APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_START` (added in Task 5 — while writing Task 4, add the route constant first or reference the literal and switch in Task 5; prefer adding the route constant in Task 4 as part of this task).
- Produces:
```ts
// Home state used by tests
const showVolunteerCard: ComputedRef<boolean>;
const showAttendanceOption: ComputedRef<boolean>;
const attendanceOpensInLabel: ComputedRef<string>;
const specialCheckWindowOpen: ComputedRef<boolean>;
function openVolunteerShift(): void;          // -> VOLUNTEER_SHIFT?sessionId=<id>
function openSpecialCheck(): void;            // -> VOLUNTEER_SPECIAL_CHECK_START?activityId=<id>&sessionId=<id>
function refreshCurrentAssignment(): void;   // calls load()
```

- [ ] **Step 1: Add the route constant and register the page (small prerequisite)**

Add `VOLUNTEER_SPECIAL_CHECK_START: 'modules/volunteer/pages/special-check-start'` to `APP_ROUTES` in `src/app/routes/app-routes.ts`, add it to `PROTECTED_ROUTES`, and add a `pages.json` entry with `"navigationBarTitleText": "Start Special Check"`. The page file itself arrives in Task 5; a route pointing to a not-yet-created page is fine between tasks.

- [ ] **Step 2: Rewrite the entry tests before changing Home**

Replace the contents of `src/modules/volunteer/tests/special-check-entry.test.mjs`. Keep the first test (shift page has no Special Check) verbatim. Build the fixture with the **mapped** response shape (the API wrapper's contract):

```js
function assignment(over = {}) {
  return {
    activityId: 789, activityTitle: 'Hackathon', orgName: 'Green Club',
    sessionId: 12, sessionNumber: 1, activityEndsAt: '2026-11-17T12:00:00Z',
    attendance: { status: 'none', window: null },
    specialCheckWindowOpen: false, ...over,
  };
}
function homeFixture(getAssignment) {
  const navigation = [], toasts = [], starts = [], resolved = [];
  const h = pageHarness('src/modules/student/pages/home.vue', {
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: getAssignment,
      startVolunteerShift: async (id) => { starts.push(id); return { activeWindows: [] }; },
      resolveVolunteerActivityId: async (id) => { resolved.push(id); return 789; },
    },
    '@/app/store/auth.store': { useAuthStore: () => ({ user: ref(null), logout() {} }) },
    '@/modules/writing/utils/memory': {
      isWritingStateCurrent: () => true, registerWritingStateReset: () => () => {},
      writingStateGeneration: () => 1,
    },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
    '@/app/core/services/pending-verification.service': { startPendingVerification: () => ({}) },
    '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
    '@/app/data/api/auth.api': {
      meRequest: async () => ({ email: 'v@example.com', name: 'Volunteer', email_verified: true }),
      updateProfileNameRequest: async () => ({}), updateProfileRequest: async () => ({}),
    },
    '@/app/data/repositories/competition-profiles.repository': {
      fetchStudentCompetitionProfiles: async () => [], linkCompetitionProfile: async () => ({}),
    },
    uni: { navigateTo: (o) => navigation.push(o.url), showToast: (o) => toasts.push(o.title) },
  });
  return { ...h, navigation, toasts, starts, resolved };
}
```

Add these tests (exact assertions; IDs and copy come from Global Constraints):

```js
test('Home renders Special Check with no attendance window', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment() }));
  await h.fire('mount'); await flush();
  assert.equal(h.state.showVolunteerCard.value, true);
  const html = await h.html();
  assert.match(html, /Special Check/); assert.match(html, /Hackathon/);
  assert.match(html, /Window closed/); assert.doesNotMatch(html, /Show attendance QR/);
});

test('Home shows both options with the same activity/session context', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment({
    attendance: { status: 'ready', window: { id: 45, startsAt: '2026-11-17T09:55:00Z', endsAt: '2026-11-17T10:30:00Z' } },
    specialCheckWindowOpen: true,
  }) }));
  await h.fire('mount'); await flush();
  const html = await h.html();
  assert.match(html, /Active now/); assert.match(html, /Window open/); assert.match(html, /Show attendance QR/);
  h.state.openVolunteerShift();
  assert.match(h.navigation.at(-1), /\/volunteer-shift\?sessionId=12$/);
  h.state.openSpecialCheck();
  assert.match(h.navigation.at(-1), /\/special-check-start\?activityId=789&sessionId=12$/);
});

test('Home disables Special Check while closed and Refresh reloads', async () => {
  let open = false;
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment({ specialCheckWindowOpen: open }) }));
  await h.fire('mount'); await flush();
  assert.match(await h.html(), /Window closed/); assert.match(await h.html(), /disabled/);
  h.state.openSpecialCheck(); assert.equal(h.navigation.length, 0);
  open = true;
  h.state.refreshCurrentAssignment(); await flush();
  const html = await h.html();
  assert.match(html, /Window open/); assert.doesNotMatch(html, /Window closed/);
});

test('attendance countdown uses server time, not the device clock', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-01-01T00:00:00Z', assignment: assignment({
    attendance: { status: 'upcoming', window: { id: 45, startsAt: '2026-01-01T00:10:00Z', endsAt: '2026-01-01T00:30:00Z' } },
  }) }));
  await h.fire('mount'); await flush();
  assert.equal(h.state.attendanceOpensInLabel.value, 'Opens in 10m');
});

test('Home never resolves an activity or starts a shift, and guards double taps', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment({ specialCheckWindowOpen: true }) }));
  await h.fire('mount'); await flush();
  h.state.openSpecialCheck(); h.state.openSpecialCheck();
  assert.equal(h.navigation.length, 1);
  assert.deepEqual(h.starts, []); assert.deepEqual(h.resolved, []);
});

test('Home hides the card when there is no assignment', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: null }));
  await h.fire('mount'); await flush();
  assert.equal(h.state.showVolunteerCard.value, false);
  h.state.openSpecialCheck(); assert.equal(h.navigation.length, 0);
});
```

Also add a test reading `app-routes.ts` / `pages.json` that asserts `VOLUNTEER_SPECIAL_CHECK_START` is registered and in `PROTECTED_ROUTES`.

- [ ] **Step 3: Run the tests to verify the new ones fail**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/special-check-entry.test.mjs`
Expected: FAIL for the rewritten tests (Home still uses the old endpoint and old navigation). The shift-page test from Task 1 passes.

- [ ] **Step 4: Rewrite Home's script and card template**

Script:
- Remove imports: `getMyVolunteerWindow`, `resolveVolunteerActivityId`, `hasActiveVolunteerWindow`, `isVolunteerWindowReady`, `extractErrorCode`, `VolunteerHomeWindowResponse` and the old `volunteerWindow` ref / `loadVolunteerWindow`.
- Add `useCurrentAssignment`, `currentServerNowMs`, `hasCurrentAttendanceWindow` imports; destructure `{ data: currentData, syncedAtMs, load: loadCurrentAssignment }`.
- Add the computed/state/functions listed in Interfaces. `attendanceOpensInLabel`: when status `ready` → `'Active now'`; when `upcoming`, compute `Math.max(0, Math.round((Date.parse(window.startsAt) - currentServerNowMs(currentData.value, syncedAtMs.value)) / 60000))` and return `'Opens in under a minute'` for `< 1`, else `'Opens in Nm'`. Guard unparseable timestamps with `'Opens soon'`.
- `openVolunteerShift()` uses `currentAssignment.value?.sessionId` and still routes to `VOLUNTEER_SHIFT?sessionId=...`.
- `openSpecialCheck()` guards on `!currentAssignment.value || isOpeningSpecialCheck.value`, sets the flag, navigates in a `try`, clears the flag in `finally`. No shift start, no activity resolution.
- `onMounted` and `onShow` call `void loadCurrentAssignment()` (keep the existing `loadWritingAvailability`, `loadCompetitionProfiles`, `loadAccount` calls).

Template (replace the single nested volunteer block):
- `v-if="showVolunteerCard"` card with kicker `Volunteer duty`, title `volunteerCardTitle` (`activityTitle · orgName · Session N`, filtering blanks).
- An attendance subsection `v-if="showAttendanceOption"` showing `attendanceOpensInLabel` and a `Show attendance QR` button calling `openVolunteerShift`.
- A Special Check subsection always rendered in the card: a state pill showing `specialCheckWindowOpen ? 'Window open' : 'Window closed'`, a `Special Check` button `:disabled="!specialCheckWindowOpen || isOpeningSpecialCheck"` calling `openSpecialCheck`, and a `Refresh` button calling `refreshCurrentAssignment`. Style it with existing `.volunteer-*` classes; no new design-system work.
- Keep the President and Writing cards and all unrelated markup unchanged.

- [ ] **Step 5: Run the entry tests to verify they pass**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/special-check-entry.test.mjs`
Expected: PASS (all tests in the file).

- [ ] **Step 6: Commit**

```bash
git add src/app/routes/app-routes.ts src/pages.json src/modules/student/pages/home.vue src/modules/volunteer/tests/special-check-entry.test.mjs
git commit -m "feat(home): discover Special Check from current assignment"
```

---

### Task 5: Dedicated Special Check start page

**Files:**
- Create: `src/modules/volunteer/pages/special-check-start.vue`
- Create: `src/modules/volunteer/tests/special-check-start.test.mjs`

**Interfaces:**
- Consumes: `useCurrentAssignment()` (Task 3), `currentAssignmentIdentity`, `CurrentAssignment` (Task 2), `startVolunteerShift`, `endVolunteerShift` from `volunteer.api.ts`, `ApiError`, `APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_START` / `APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN` (Task 4 / existing).
- Produces: start-page state/actions used by tests:
```ts
const phase: Ref<'loading' | 'ready' | 'closed' | 'error' | 'uncertain'>;
const isStarting: Ref<boolean>;
const activityId: Ref<number | null>;
const sessionId: Ref<number | null>;
const errorMessage: Ref<string>;
function refresh(): Promise<void>;
function start(): Promise<void>;
function back(): void;
```

- [ ] **Step 1: Write the failing tests**

Use `pageHarness('src/modules/volunteer/pages/special-check-start.vue', ...)` with a fixture built around the **mapped** response shape. Overrides: `@/app/data/api/volunteer.api` supplies `getMyCurrentVolunteerAssignment` (mutable response, failure flag, call counter), `startVolunteerShift` (records ids; optional deferred promise or throw), `endVolunteerShift` (records ids; optional throw); `uni.navigateTo(options)` pushes `options.url` then calls `options.success?.()` unless `navFail`, in which case it calls `options.fail?.({ errMsg: 'navigateTo:fail' })`; `navigateBack()` counts.

```js
const ready = (over = {}) => ({
  activityId: 789, activityTitle: 'Hackathon', orgName: 'Green Club',
  sessionId: 12, sessionNumber: 1, activityEndsAt: null,
  attendance: { status: 'none', window: null },
  specialCheckWindowOpen: true, ...over,
});
function fixture(options = {}) {
  const navigation = [], starts = [], ends = [], backs = [];
  let response = { serverTime: '2026-11-17T10:00:00Z', assignment: ready(options.assignment) };
  let loadFail = false, navFail = options.navFail === true, endFail = options.endFail === true;
  const autoNavSuccess = options.autoNavSuccess !== false;
  const h = pageHarness('src/modules/volunteer/pages/special-check-start.vue', {
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: async () => { if (loadFail) throw new Error('offline'); return response; },
      startVolunteerShift: async (id) => {
        starts.push(id);
        if (options.start) await options.start.promise;
        if (options.startCode) throw new ApiError('Already on shift', 400, { error_code: options.startCode });
        if (options.startFail) throw new ApiError('Not assigned', 403, { message: 'Not assigned' });
        return { activeWindows: [], secretKey: 'memory-only', sessionId: id };
      },
      endVolunteerShift: async (id) => {
        ends.push(id);
        if (endFail) throw new Error('network');
        return { message: 'ok', durationMinutes: 1, totalScans: 0 };
      },
    },
    uni: {
      navigateTo: (o) => { navigation.push(o.url); if (navFail) o.fail?.({ errMsg: 'navigateTo:fail' }); else if (autoNavSuccess) o.success?.(); },
      navigateBack: () => backs.push(true), showToast() {},
    },
  });
  return { ...h, navigation, starts, ends, backs, setResponse: (r) => { response = r; }, failLoad: () => { loadFail = true; }, failEnd: () => { endFail = true; } };
}

test('closed window shows state and never starts the shift', async () => {
  const h = fixture({ assignment: { specialCheckWindowOpen: false } });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  assert.equal(h.state.phase.value, 'closed');
  await h.state.start();
  assert.deepEqual(h.starts, []);
  assert.match(await h.html(), /window is closed/i);
  assert.match(await h.html(), /disabled/);
});

test('changed assignment or failed refresh blocks start', async () => {
  const h = fixture();
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  h.setResponse({ serverTime: '2026-11-17T10:00:00Z', assignment: ready({ sessionId: 13 }) });
  await h.state.start();
  assert.deepEqual(h.starts, []);
  assert.equal(h.state.phase.value, 'error');
  assert.match(h.state.errorMessage.value, /no longer available/);
});

test('explicit start accepts empty active_windows and opens the scanner with both IDs', async () => {
  const h = fixture();
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  await h.state.start();
  assert.deepEqual(h.starts, [12]);
  assert.match(h.navigation.at(-1), /special-check-scan\?activityId=789&sessionId=12$/);
});

test('ALREADY_ON_SHIFT is tolerated; other start errors show a message and allow retry', async () => {
  const a = fixture({ startCode: 'ALREADY_ON_SHIFT' });
  await a.fire('onLoad', { activityId: '789', sessionId: '12' }); await a.state.start();
  assert.match(a.navigation.at(-1), /special-check-scan/);
  const b = fixture({ startFail: true });
  await b.fire('onLoad', { activityId: '789', sessionId: '12' }); await b.state.start();
  assert.equal(b.state.phase.value, 'error');
  assert.equal(b.navigation.length, 0);
  assert.match(b.state.errorMessage.value, /Not assigned/);
});

test('double tap cannot start twice', async () => {
  const start = deferred();
  const h = fixture({ start });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  const a = h.state.start(), b = h.state.start();
  await flush();
  assert.equal(h.starts.length, 1, 'isStarting guard blocks the second tap');
  start.resolve(); await Promise.all([a, b]);
});

test('navigation failure ends the started shift once; cleanup failure shows the uncertain state', async () => {
  for (const endFail of [false, true]) {
    const h = fixture({ navFail: true, endFail });
    await h.fire('onLoad', { activityId: '789', sessionId: '12' });
    await h.state.start();
    await flush();
    assert.deepEqual(h.ends, [12]);
    assert.equal(h.state.phase.value, endFail ? 'uncertain' : 'ready');
    assert.deepEqual(h.ends, [12], 'no automatic cleanup retry');
  }
});

test('backing out while start is in flight ends the shift when the start resolves', async () => {
  const start = deferred();
  const h = fixture({ start });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  const pending = h.state.start();
  await h.fire('unmount');
  start.resolve(); await pending; await flush();
  assert.deepEqual(h.ends, [12]);
  assert.equal(h.navigation.length, 0);
});

test('hiding the page never ends a shift', async () => {
  const h = fixture({ autoNavSuccess: false }); // keep startedSessionId set
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  await h.state.start();
  await h.fire('onHide');
  assert.deepEqual(h.ends, []);
});
```
Import `ApiError` and `deferred` from `./special-check-harness.mjs` (the harness's `ApiError` is the class the page imports via `@/app/data/api/http.client`). Also add `test('start page is registered as a protected route')` reading `app-routes.ts` and `pages.json`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/special-check-start.test.mjs`
Expected: FAIL — page file missing.

- [ ] **Step 3: Implement the start page**

Script:
- `parseNumberParam(query, key)` copying the helper from `special-check-scan.vue` (string / number / first-of-array, `Number.parseInt`, finite check).
- `onLoad(query)`: set `activityId` / `sessionId`; if either is null → `phase = 'error'`, message `"Your current assignment is no longer available. Return to Home and retry."`; else `await refresh()`.
- `refresh()`: `await load()`; with `a = data.value.assignment`:
  - `a === null || currentAssignmentIdentity(a) !== \`${activityId.value}:${sessionId.value}\`` → `phase = 'error'`, exact message above.
  - `!a.specialCheckWindowOpen` → `phase = 'closed'`, message from Global Constraints.
  - else → `phase = 'ready'`, clear error.
- `start()`: guard `phase !== 'ready' || isStarting` → return. Set `isStarting = true`. Re-run the same checks against a **fresh** `await load()` (silent failure yields null → error); abort without calling `startVolunteerShift` when identity/state fails. Then `await startVolunteerShift(sessionId)`; treat `ApiError` with `extractErrorCode(error.data) === 'ALREADY_ON_SHIFT'` as success; other errors → `phase = 'error'`, message from server or generic, `isStarting = false`, return.
- On successful start set `startedSessionId = sessionId`. Navigation:
  ```ts
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN)}?activityId=${activityId.value}&sessionId=${sessionId.value}`,
    success: () => { startedSessionId = null; navigated = true; },
    fail: () => {
      void endStartedShiftOnce().then((ok) => {
        phase.value = ok ? 'ready' : 'uncertain';
        errorMessage.value = ok
          ? 'Could not open the scanner. Your shift was ended; please try again.'
          : 'The scanner could not be opened and we could not confirm your shift was ended. Check with an organizer before starting again.';
      });
    },
  });
  ```
- `endStartedShiftOnce()`: if `startedSessionId === null || cleanupAttempted` return `false` (or `true` when already cleaned); set `cleanupAttempted = true`; try `await endVolunteerShift(startedSessionId)` → set `startedSessionId = null`, return `true`; catch → return `false`. Never retry automatically.
- `disposed` flag set in `onUnmounted`; after a successful start, if `disposed` → `void endStartedShiftOnce()` instead of navigating. `onUnmounted`: set `disposed = true`, and if `startedSessionId !== null` call `void endStartedShiftOnce()`. `onHide`: do **not** end; `onShow`: if `navigated` then reset it and `void refresh()` (returning from the scanner).
- Template: hero + context from `activityId`/`sessionId` is not available as a title from discovery unless stored — store `activityTitle` from the discovery assignment into a ref during `refresh()` and display it; show the shared-shift warning copy verbatim; state-specific copy for `closed` / `error` / `uncertain`; `Start shift` button only when `phase === 'ready'`, `:disabled="isStarting"`; `Refresh` button for `closed`/`error`; `Back` button calling `back()` (`uni.navigateBack()`).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/modules/volunteer/tests/special-check-start.test.mjs`
Expected: PASS (all tests in the file).

- [ ] **Step 5: Commit**

```bash
git add src/modules/volunteer/pages/special-check-start.vue src/modules/volunteer/tests/special-check-start.test.mjs
git commit -m "feat(special-checks): add explicit start page with shift cleanup"
```

---

### Task 6: Full verification

**Files:** none (verification only).

- [ ] **Step 1: Run the whole suite**

Run: `npm test > /tmp/cams-test-final.txt 2>&1 || true; grep -E '^ℹ (pass|fail)|^✖ failing tests:' /tmp/cams-test-final.txt | head -20`
Expected: the pass count is higher than baseline; no previously passing file in the baseline's passing set has become failing. Specifically `special-check-entry.test.mjs`, `special-check-scan-lifecycle.test.mjs`, `special-check-scan-confirm.test.mjs`, `special-check-qr-lifecycle.test.mjs`, and the new test files pass.

- [ ] **Step 2: Run the type check and compare to baseline**

Run: `npm run type-check 2>&1 | head -40`
Expected: no *new* errors in the files this plan touched; pre-existing errors elsewhere are acceptable and should be noted, not fixed here.

- [ ] **Step 3: Confirm the untouched scanner**

Run: `git diff --name-only <base sha>..HEAD | grep -E 'special-check-scan.vue|volunteer-window|volunteer.models.ts'`
Expected: no output. If any of those files appear, revert that change — they are out of scope.

- [ ] **Step 4: Final commit if verification produced no file changes**

No commit needed for read-only verification. Report pass counts and any baseline deltas to the human partner.
