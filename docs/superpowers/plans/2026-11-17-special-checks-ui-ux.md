# Special Student Checks (Activity-Wide) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the three H5 screens for activity-wide, flag-only Special Checks — student rotating QR, volunteer scan/manual mark, president window control + marks list — following the existing role-module and Vibrant Campus patterns.

**Architecture:** A small, self-owned data layer (endpoints, defensive mappers, API wrappers, HMAC helper) feeds three focused pages added inside the existing role modules. No backend or existing-page restructuring; each entry page gets one conditional entry card/button that navigates to the new page. All API calls are activity-scoped and use the activity id (never a session id); secrets stay in component refs only.

**Tech Stack:** uni-app Vue 3 `<script setup>` + TypeScript, uview-plus (`up-` components), `uqrcodejs` for QR generation, `html5-qrcode@2.3.8` for scanning, `node --test` `.mjs` tests with Node's native TS support, `vue-tsc` type-check.

**Spec:** `docs/superpowers/specs/2026-11-17-special-checks-ui-ux-design.md` (UI/UX) and `docs/FRONTEND_SPECIAL_CHECKS_API_GUIDELINE.md` (API contract).

**Execution note:** The spec names branch `feat/special-checks`; the worktree is currently on `feature/special-student-tracking`. Create an isolated worktree/branch (`feat/special-checks`) before starting Task 1, per `using-git-worktrees`.

## Global Constraints

- Feature name is exactly **"Special Check"**; actions: "Open Special Check" (president), "Mark as Special" (volunteer), badge "Marked Special". Optional explainer: *"An organizer-only flag for this activity"*. Never use attendance / stamp / certificate wording; never list what the flag "doesn't affect".
- Special checks are **activity-wide, not session-scoped**. Every URL uses the numeric `activity_id`; the volunteer page must never send a session id.
- `secret_key` is held in a component `ref` only — never persisted, logged, or sent anywhere except local HMAC computation; clear it on unmount.
- QR algorithm: interval = `floor(serverSec / 30)`; message = `"{student_id}:{activity_id}:{interval}"`; token = first 16 lowercase hex chars of HMAC-SHA256; QR text = `"{student_id}:{activity_id}:{token}"`. Reuse `hmacSha256Hex()` from `src/app/core/crypto/hmac.ts`; do **not** reuse its `ROTATION_INTERVAL_SECONDS` (5), `currentInterval`, or `volunteerToken`.
- Rotation phase derives from `server_time` + elapsed local time; the 1s tick is purely visual. Device clock must not drive the token.
- Polling: volunteer `volunteer/status` every **3s** while visible only; president **no auto-polling** (pull-to-refresh + after open/close); student 1s local tick. Clear all timers, debounce handle, and banner timers on unmount.
- `html5-qrcode` pinned to **2.3.8** (exact, no caret). Decoded text is posted **verbatim** as `qr_payload` — no parsing/re-encoding. Single scanner instance, busy-lock, `stop()`/`clear()` on unmount/window close. Camera denied/no camera → auto-switch to manual tab with inline notice.
- Manual search: **300ms** debounce, **min 2 chars** (no request below that — show hint), sends `student_number` (university ID).
- Errors: extract `message` from the CAMS envelope and show it **verbatim**; branch only on HTTP status (`ApiError.statusCode`) and scan `status`. Never parse message text. `ALREADY_MARKED` is HTTP 200 and renders as a **neutral info** banner with the original marker/time — never red/error.
- Integration: bearer token is already handled by `http.client`. Handle `409` (already open → toast + refresh), `400` (nothing to close / window closed / not registered / invalid QR / off-shift → message + refresh), `403` no-permission card, `404` message + refresh. Validate `q < 2` locally before any call.
- `npm run type-check` and `npm test` must both pass after every task that touches TS or tests.
- Testability: `.mjs` tests import `.ts` via Node v24 type stripping with explicit relative extensions and cannot resolve `@/`. Keep `special-check.models.ts` and other pure modules free of runtime `@/` imports; load modules with runtime imports (crypto, API client) through the repo's `ts.transpileModule` + injected-`require` harness. `api.constants.ts` reads `import.meta.env.VITE_API_BASE_URL` directly, which throws under Node — never import it directly in a `.mjs` test; assert endpoint URLs through the API-client test instead.
- Pages draw their own headers (`globalStyle.navigationStyle: "custom"`; there is no `up-navbar` in this repo). Give each new page a hand-rolled header plus safe-area bottom padding like the role pages, and import design tokens with `@import '@/styles/design-tokens.scss';`.

## Review Focus

These are the conditions the spec implies but no task's happy-path test exercises; each has an explicit check in the task that owns the code.

1. **Volunteer activity id sourcing** — `volunteer-shift.vue` currently knows only `sessionId`; `startVolunteerShift`'s documented response has no `activity_id`. If the live response omits it, the entry would navigate with a bogus id and every special-check call would 404. Pinned by Task 6's mapper test + guard, and called out again in Task 8's manual verification against the real backend.
2. **Duplicate mark is not an error** — a `200 ALREADY_MARKED` must show the original marker/time in a blue/grey info banner, never a red error/toast. Pinned by Task 2's `scanStatusTone` test and Task 6's template assertions.
3. **Rotation phase from server time** — if the token is derived from `Date.now()` the server rejects it on clock drift; the QR must rotate on `server_time + (nowMs - localSyncMs)`. Pinned by Task 1's fixed-vector/remaining-seconds test and Task 5's grep assertions for `specialQrToken`/`specialQrRemainingSeconds`/1s tick with no device-clock token.
4. **Search response `results` key** — `unwrapApiPayload` would strip the endpoint's own top-level `results` and lose `query`/`total`, like the existing registered-students caveat. Pinned by Task 2's mapper test and Task 3's no-unwrap assertion.
5. **Scanner lifecycle and camera fallback** — a denied camera or a missed `stop()`/`clear()` leaves a broken scanner / leaked stream. Pinned by Task 6's grep assertions for the start-error catch, manual-tab switch, and unmount cleanup.

---

### Task 1: Endpoint constants + special-check QR crypto

**Files:**
- Modify: `src/app/core/constants/api.constants.ts`
- Create: `src/app/core/crypto/special-check.ts`
- Test: `src/app/core/crypto/special-check.test.mjs`

**Interfaces:**
- Consumes: `hmacSha256Hex(key, message)` from `@/app/core/crypto/hmac`.
- Produces:
  - `SPECIAL_CHECK_ENDPOINTS` with 10 members: `WINDOW_OPEN(id)`, `WINDOW_CLOSE(id)`, `WINDOW(id)`, `LIST(id)`, `MY_QR(id)`, `MY_HISTORY` (string `/me/special-checks`), `VOLUNTEER_STATUS(id)`, `SCAN(id)`, `MARK_MANUAL(id)`, `REGISTERED_STUDENTS(id, q, limit = 20)`. All activity-scoped paths are `/activities/${id}/special-checks/...`.
  - `SPECIAL_QR_INTERVAL_SECONDS = 30`.
  - `specialQrInterval(serverSec: number): number` → `Math.floor(serverSec / 30)`.
  - `specialQrRemainingSeconds(serverTimeSec: number, localSyncMs: number, nowMs: number, intervalSec = 30): number` → seconds left in the current 30s slot, integer `1..intervalSec`, computed from `serverTimeSec + (nowMs - localSyncMs) / 1000` (clamp to `intervalSec` when elapsed is negative/zero).
  - `specialQrToken(secret: string, studentId: number, activityId: number, interval: number): Promise<string>` → first 16 chars of `hmacSha256Hex(secret, `${studentId}:${activityId}:${interval}`)`.
  - `specialQrPayload(studentId: number, activityId: number, token: string): string` → `${studentId}:${activityId}:${token}`.

- [ ] **Step 1: Write the failing test with a fixed vector**

Pin this vector (verified against Node's `crypto.createHmac`): secret = 64 × `"a"`, `server_time = 1731790000`, `studentId = 456`, `activityId = 789`. Expected interval `57726333`, token `"40af9f9fa1d99b1a"`, payload `"456:789:40af9f9fa1d99b1a"`, remaining `20`. `special-check.ts` imports the primitive from `./hmac`, which Node cannot resolve as a bare relative specifier, so load it through the repo's `ts.transpileModule` + injected-`require` harness (as in `src/app/data/api/writing/api.test.mjs`) and inject the real `hmac.ts` module (it has no runtime imports and CAN be imported directly with its explicit `.ts` extension). Endpoint URLs are asserted in Task 3's API test, not here.

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { hmacSha256Hex } from './hmac.ts';

function loadSpecialCheck() {
  const source = readFileSync(new URL('./special-check.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((specifier) => {
    if (specifier === './hmac') return { hmacSha256Hex };
    throw new Error(`Unexpected dependency: ${specifier}`);
  }, module, module.exports);
  return module.exports;
}
const sc = loadSpecialCheck();

test('30s interval and remaining seconds use server time + elapsed local', () => {
  assert.equal(sc.SPECIAL_QR_INTERVAL_SECONDS, 30);
  assert.equal(sc.specialQrInterval(1731790000), 57726333);
  assert.equal(sc.specialQrRemainingSeconds(1731790000, 1000, 1000), 20);
  assert.equal(sc.specialQrRemainingSeconds(1731790000, 1000, 11000), 10);
});
test('token is first 16 lowercase hex chars of HMAC-SHA256 and payload is raw', async () => {
  assert.equal(await sc.specialQrToken('a'.repeat(64), 456, 789, 57726333), '40af9f9fa1d99b1a');
  assert.equal(sc.specialQrPayload(456, 789, '40af9f9fa1d99b1a'), '456:789:40af9f9fa1d99b1a');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/crypto/special-check.test.mjs`
Expected: FAIL — imported members / module do not exist.

- [ ] **Step 3: Implement the constant block and the crypto helper**

Add `SPECIAL_CHECK_ENDPOINTS` to `api.constants.ts` using the file's existing function-per-URL style and `encodeURIComponent(query)` for the search URL. Create `special-check.ts`: import only `hmacSha256Hex` from `./hmac`, define the pure interval/remaining functions and the two token/payload functions above. Keep the implementation small; no fallback token source and no storage.

- [ ] **Step 4: Run the test, then type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/crypto/special-check.test.mjs`
Expected: PASS (2 tests). The 10 endpoint URLs are asserted by the API-client test in Task 3.
Run: `npm run type-check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/core/constants/api.constants.ts src/app/core/crypto/special-check.ts src/app/core/crypto/special-check.test.mjs
git commit -m "feat(special-checks): add activity-scoped endpoints and 30s HMAC QR helper"
```

---

### Task 2: Defensive models, mappers and status → UI helpers

**Files:**
- Create: `src/app/data/models/special-check.models.ts`
- Test: `src/app/data/models/special-check.models.test.mjs`

**Interfaces:**
- Consumes: nothing from Tasks 3+.
- Produces (all consumed by Tasks 3–7):
  - `SpecialCheckWindow { id, activityId, isOpen, openedAt, closedAt: string|null, openedByUserId: string|null, totalMarked }`; `mapSpecialCheckWindow(raw)`; `windowPhase(w): 'never' | 'open' | 'closed'` (`w.id === 0` → `'never'`).
  - `SpecialCheckListItem { specialCheckId, studentId, universityId, name, department, year, method, markedAt, markedByName: string|null, isValid }`; `mapSpecialChecksList(raw)` → `{ activityId, activityTitle, windowOpen, total, checks }`.
  - `ActivateSpecialQr { studentId, activityId, activityTitle, secretKey, rotationIntervalSeconds, serverTime, windowOpenedAt }`; `mapActivateSpecialQr(raw)`.
  - `MySpecialCheck { activityId, activityTitle, method, markedAt, markedByName: string|null }`; `mapMySpecialChecks(raw)` → `{ total, checks }`.
  - `SpecialCheckStudent { studentId, universityId, name, department, year }`; `mapSpecialCheckStudent(raw)`; `mapSpecialCheckStudentSearch(raw)` → `{ query, results, total }` — **unwrap only a genuine `data` wrapper**; never call `unwrapApiPayload` (own top-level `results` key).
  - `ScanResultStudent` (same shape as `SpecialCheckStudent`); `ScanResult { status: 'MARKED' | 'ALREADY_MARKED' | string, message, student, method, markedAt, markedByName: string|null }`; `mapScanResult(raw)`.
  - `VolunteerSpecialStatus { isOnShift, windowOpen, activityId, activityTitle, serverTime, totalMarked }`; `mapVolunteerSpecialStatus(raw)`.
  - `scanStatusTone(status: string): 'success' | 'info'` — `'MARKED'` → `'success'`, everything else (`'ALREADY_MARKED'` included) → `'info'`.
  - `extractSpecialCheckMessage(raw: unknown): string` — read `message` from the CAMS envelope (`data.message` tolerated), return `''` when absent; never parse the text.
  - Local `asRecord` / `readString` / `readNumber` / `readNullableString` helpers mirroring `volunteer.models.ts`.

- [ ] **Step 1: Write the failing mapper/helper tests**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from './special-check.models.ts';

test('every mapper tolerates missing, null and wrong-typed fields', () => {
  assert.deepEqual(M.mapSpecialCheckWindow(null), {
    id: 0, activityId: 0, isOpen: false, openedAt: '', closedAt: null,
    openedByUserId: null, totalMarked: 0,
  });
  assert.equal(M.windowPhase({ id: 0 }), 'never');
  assert.equal(M.windowPhase({ id: 7, isOpen: true }), 'open');
  assert.deepEqual(M.mapSpecialCheckStudentSearch(null), { query: '', results: [], total: 0 });
  assert.deepEqual(M.mapMySpecialChecks({ checks: null }), { total: 0, checks: [] });
});
test('search mapper keeps its own top-level results/query/total', () => {
  const body = { query: 'STU-2023', results: [{ student_id: 42, university_id: 'STU-2023-0042', name: 'John Doe', department: 'CS', year: 3 }], total: 1 };
  assert.deepEqual(M.mapSpecialCheckStudentSearch(body).results, [{
    studentId: 42, universityId: 'STU-2023-0042', name: 'John Doe', department: 'CS', year: 3,
  }]);
  assert.equal(M.mapSpecialCheckStudentSearch(body).query, 'STU-2023');
  assert.equal(M.mapSpecialCheckStudentSearch({ data: body }).total, 1);
});
test('duplicate status uses the neutral tone and messages are shown verbatim', () => {
  assert.equal(M.scanStatusTone('MARKED'), 'success');
  assert.equal(M.scanStatusTone('ALREADY_MARKED'), 'info');
  const original = 'QR code has expired (rotates every 30 seconds). Ask the student to show the refreshed code.';
  assert.equal(M.extractSpecialCheckMessage({ error: 'Validation Error', message: original }), original);
  assert.equal(M.extractSpecialCheckMessage({ data: { message: original } }), original);
  assert.equal(M.extractSpecialCheckMessage(null), '');
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/special-check.models.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the models file**

Mirror `volunteer.models.ts`: plain interfaces + `map*` functions using local `asRecord`/`readString`/`readNumber`. `mapScanResult` must preserve `status` as a string (unknown future values fall back to the info tone). `extractSpecialCheckMessage` only reads fields, no text parsing.

- [ ] **Step 4: Run the test, then type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/special-check.models.test.mjs`
Expected: PASS (3 tests).
Run: `npm run type-check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/data/models/special-check.models.ts src/app/data/models/special-check.models.test.mjs
git commit -m "feat(special-checks): add defensive models and status mapping helpers"
```

---

### Task 3: API client wrappers (all 10 endpoints)

**Files:**
- Create: `src/app/data/api/special-checks.api.ts`
- Test: `src/app/data/api/special-checks.api.test.mjs`

**Interfaces:**
- Consumes: `SPECIAL_CHECK_ENDPOINTS` (Task 1), all mappers (Task 2), `request` from `@/app/data/api/http.client`.
- Produces these named exports (each `Promise` of its Task 2 mapped type):
  - `openSpecialCheckWindow(activityId): Promise<SpecialCheckWindow>`
  - `closeSpecialCheckWindow(activityId): Promise<SpecialCheckWindow>`
  - `getSpecialCheckWindow(activityId): Promise<SpecialCheckWindow>`
  - `getSpecialChecks(activityId): Promise<SpecialChecksList>`
  - `activateMySpecialQr(activityId): Promise<ActivateSpecialQr>`
  - `getMySpecialCheckHistory(): Promise<MySpecialChecksList>`
  - `getVolunteerSpecialStatus(activityId): Promise<VolunteerSpecialStatus>`
  - `scanSpecialQr(activityId, qrPayload): Promise<ScanResult>`
  - `markSpecialManually(activityId, studentNumber): Promise<ScanResult>`
  - `searchSpecialCheckStudents(activityId, query, limit?): Promise<SpecialCheckStudentSearch>`
  - All failures propagate the `ApiError` unchanged (pages inspect `statusCode`/`data`).

- [ ] **Step 1: Write the failing API test with an injected `request`**

Mirror the `load()` transpile/inject harness in `src/app/data/api/writing/api.test.mjs`: transpile owned TS modules with `ts.transpileModule` (CommonJS / ES2022) and execute with `new Function('require','module','exports', compiled)`. Inject:
- `@/app/data/api/http.client` → a stub `{ request }` that records `{ url, method, data }` and can throw a stub `ApiError` carrying `statusCode`/`data`.
- `@/app/data/models/special-check.models` → the real mappers, imported directly as `../models/special-check.models.ts` (that file has no runtime imports).
- `@/app/core/constants/api.constants` → the real constants loaded through the same harness, but first rewrite `import.meta` to an injectable `__meta` in the compiled source (`.replaceAll('import.meta', '__meta')`) and pass `{ __meta: { env: {} } }` into `new Function`; otherwise `import.meta.env.VITE_API_BASE_URL` throws under Node. This also lets one assertion pin all 10 real endpoint URLs before the wrapper cases run.

Assert each case's exact `{ url, method, data }` and mapped result (10 cases), e.g.:

```js
const cases = [
  ['openSpecialCheckWindow', [789], 'POST', '/activities/789/special-checks/window/open', undefined, windowRaw],
  ['closeSpecialCheckWindow', [789], 'POST', '/activities/789/special-checks/window/close', undefined, windowRaw],
  ['getSpecialCheckWindow', [789], 'GET', '/activities/789/special-checks/window', undefined, windowRaw],
  ['getSpecialChecks', [789], 'GET', '/activities/789/special-checks', undefined, listRaw],
  ['activateMySpecialQr', [789], 'POST', '/activities/789/special-checks/my-qr', undefined, qrRaw],
  ['getMySpecialCheckHistory', [], 'GET', '/me/special-checks', undefined, historyRaw],
  ['getVolunteerSpecialStatus', [789], 'GET', '/activities/789/special-checks/volunteer/status', undefined, statusRaw],
  ['scanSpecialQr', [789, '456:789:40af9f9fa1d99b1a'], 'POST', '/activities/789/special-checks/scan',
    { qr_payload: '456:789:40af9f9fa1d99b1a' }, markedRaw],
  ['markSpecialManually', [789, 'STU-2023-0042'], 'POST', '/activities/789/special-checks/mark-manual',
    { student_number: 'STU-2023-0042' }, markedRaw],
  ['searchSpecialCheckStudents', [789, 'STU-2023'], 'GET',
    '/activities/789/special-checks/volunteer/registered-students?q=STU-2023&limit=20', undefined, searchRaw],
];
// one test per case: assert.deepEqual(requests.at(-1), { url, method, data }); mapped result equals expectation
```

Make `searchRaw` include top-level `query`, `results`, and `total`, so its mapped-result assertion also proves the endpoint's `results` key was not stripped.

Add two more tests: (a) `scanSpecialQr` forwards the decoded string **byte-for-byte** (assert with a payload containing unusual `:`/whitespace characters), and (b) a stub `ApiError({ statusCode: 409, data: { message: 'A special check window is already open for this activity' } })` propagates with `statusCode === 409` and the envelope intact.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/api/special-checks.api.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the API client**

One `request<unknown>({ url, method, data? })` per wrapper; apply the matching mapper to the returned payload. For `searchSpecialCheckStudents`, pass the raw response to `mapSpecialCheckStudentSearch` **without** `unwrapApiPayload`. For `GET` wrappers and the bodyless `POST` wrappers (open/close/my-qr) omit `data`; only `scanSpecialQr` (`{ qr_payload }`) and `markSpecialManually` (`{ student_number }`) send a JSON body. Do not catch or transform errors.

- [ ] **Step 4: Run the test, then type-check**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/api/special-checks.api.test.mjs`
Expected: PASS (12 tests).
Run: `npm run type-check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/data/api/special-checks.api.ts src/app/data/api/special-checks.api.test.mjs
git commit -m "feat(special-checks): add API client for all 10 endpoints"
```

---

### Task 4: Register routes and page metadata

**Files:**
- Modify: `src/app/routes/app-routes.ts` (add 3 keys after `VOLUNTEER_SHIFT` / president keys; add the same 3 to `PROTECTED_ROUTES`)
- Modify: `src/pages.json` (3 page entries; president entry gets `enablePullDownRefresh: true`)

**Interfaces:**
- Consumes: nothing.
- Produces: `APP_ROUTES.STUDENT_SPECIAL_CHECK_QR = 'modules/student/pages/special-check-qr'`, `APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN = 'modules/volunteer/pages/special-check-scan'`, `APP_ROUTES.PRESIDENT_SPECIAL_CHECKS = 'modules/president/pages/president-special-checks'`; all three protected.

- [ ] **Step 1: Add the three route constants and protected-route entries**

Use the existing naming style (`STUDENT_*`, `VOLUNTEER_*`, `PRESIDENT_*`); add each constant to `APP_ROUTES` and to the `PROTECTED_ROUTES` set so the auth middleware guards them.

- [ ] **Step 2: Add the three pages to `pages.json`**

Place each entry next to its role's existing pages with a `navigationBarTitleText` of `Special Check` / `Special Check` / `Special Checks` respectively. The president entry must include `"enablePullDownRefresh": true`; the volunteer/student entries must not (they manage their own refresh).

- [ ] **Step 3: Verify**

Run: `npm run type-check`
Expected: PASS (pages.json is not TS-validated, so missing .vue files do not fail here; they are created in Tasks 5–7).
Run: `grep -n "SPECIAL_CHECK\|special-check" src/app/routes/app-routes.ts src/pages.json`
Expected: 3 route constants, 3 protected entries, 3 page entries.

- [ ] **Step 4: Commit**

```bash
git add src/app/routes/app-routes.ts src/pages.json
git commit -m "feat(special-checks): register three role pages and protect routes"
```

---

### Task 5: Student screen — rotating QR, refresh, history, error state

**Files:**
- Create: `src/modules/student/pages/special-check-qr.vue`

**Interfaces:**
- Consumes: `activateMySpecialQr`, `getMySpecialCheckHistory` (Task 3); `ActivateSpecialQr`, `extractSpecialCheckMessage` (Task 2); `specialQrInterval`, `specialQrRemainingSeconds`, `specialQrToken`, `specialQrPayload`, `SPECIAL_QR_INTERVAL_SECONDS` (Task 1 — the 30s/interval/countdown behaviour is pinned by Task 1's test); `UQRCode` and the `UQRCodeModule[][]` render pattern from `volunteer-shift.vue`; `ApiError` from `http.client`.
- Produces: page at `APP_ROUTES.STUDENT_SPECIAL_CHECK_QR`, expecting `?activityId=N` query; no exports.

- [ ] **Step 1: Implement the page script**

State: `activityId`, `phase: 'loading' | 'active' | 'error'`, `errorMessage`, `qr` (ActivateSpecialQr | null), `history`, `secretKey = ref('')` (memory only), `serverTimeSec`, `localSyncMs`, `nowMs = ref(Date.now())`, `currentInterval`, `remainingSeconds`, `qrModules`, `qrRenderError`, `isRefreshing`. On `onLoad` parse `activityId` from query and call `loadQr()` + `loadHistory()`; `loadQr()` calls `activateMySpecialQr(activityId)` then stores `secretKey`, `serverTimeSec`, `localSyncMs = Date.now()`, starts the 1s tick, and computes the QR; on `ApiError` with status 400/404 set `phase='error'` and `errorMessage = extractSpecialCheckMessage(error.data)` (verbatim), render no QR. Start `setInterval(() => { nowMs.value = Date.now(); ... }, 1000)`; each tick recomputes `serverSec = serverTimeSec + (nowMs - localSyncMs)/1000`, `interval = specialQrInterval(serverSec)`, `remainingSeconds = specialQrRemainingSeconds(...)`, and only when the interval changed re-derives the token with `specialQrToken(secretKey, studentId, activityId, interval)` + `specialQrPayload(...)` and re-renders. `refreshNow()` re-calls `loadQr()` (fresh secret invalidates old QR) with actions disabled in flight. `onUnmounted`: clear the interval, set `secretKey.value = ''`, clear refs. Catch `UQRCode.make()` failures into `qrRenderError` (same try/catch pattern as `volunteer-shift.vue`).

- [ ] **Step 2: Implement template + styles**

Use the existing page/section-card and `qr-grid`/`qr-row`/`qr-cell-dark` UQRCode render pattern (copy the module grid from `volunteer-shift.vue` lines 853–862), QR ~260px. Active state: centered QR card, student name + university ID, countdown text `"Refreshes in {{ remainingSeconds }}s"` driven by the tick, instruction **"Show this QR to a volunteer"**, a ghost/plain **"Refresh now"** button, and the hint *"Don't use a screenshot — the code changes every 30s"*. Inactive/error: show `errorMessage` verbatim in a card, *"Ask the president to open Special Check"*, and a **"Try again"** button; no QR markup. History section titled **"My Special Check history"** with rows for activity title, formatted date, method, and a muted **"Marked Special"** badge. Neutral explainer *"An organizer-only flag for this activity"*. Show a loading state while `phase==='loading'`. Use design tokens from `src/styles/design-tokens.scss` (`$card`, `$text-secondary`, `$primary-gradient`, etc.) consistent with other role pages; no attendance/stamp/certificate words.

- [ ] **Step 3: Verify**

Run: `npm run type-check`
Expected: PASS.
Run: `grep -nE "setInterval|clearInterval|secretKey.value = ''|extractSpecialCheckMessage|specialQrToken|specialQrRemainingSeconds|uni\.setStorage|console\." src/modules/student/pages/special-check-qr.vue`
Expected: timer setup + clear, secret clearing, verbatim-message helper, server-time token/remaining present; no `uni.setStorage`, no `console.` logging of the secret.
Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/crypto/special-check.test.mjs`
Expected: PASS (unchanged from Task 1).

- [ ] **Step 4: Commit**

```bash
git add src/modules/student/pages/special-check-qr.vue
git commit -m "feat(special-checks): student rotating QR screen with history"
```

---

### Task 6: Volunteer screen — status gate, QR scan, manual fallback

**Files:**
- Modify: `package.json`, `package-lock.json` (install exact `html5-qrcode@2.3.8`)
- Modify: `src/app/data/models/volunteer.models.ts` (add `activityId` to `VolunteerShiftInfo` + `mapVolunteerShiftInfo`)
- Create: `src/app/data/models/volunteer-shift-activity.test.mjs`
- Create: `src/modules/volunteer/pages/special-check-scan.vue`

**Interfaces:**
- Consumes: `getVolunteerSpecialStatus`, `scanSpecialQr`, `markSpecialManually`, `searchSpecialCheckStudents` (Task 3); `scanStatusTone`, `extractSpecialCheckMessage`, types (Task 2); `Html5Qrcode` from `html5-qrcode`; `ApiError`.
- Produces: page at `APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN`, expecting `?activityId=N`; the `activityId` field on `VolunteerShiftInfo` (read from `activity_id`, default `0`) used by the Task 8 entry guard.

- [ ] **Step 1: Install and pin the scanner dependency**

Run: `npm install --save-exact html5-qrcode@2.3.8`
Expected: `package.json` dependencies contain `"html5-qrcode": "2.3.8"` (no `^`), lockfile updated.

- [ ] **Step 2: Write the failing test for activity-id sourcing**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mapVolunteerShiftInfo } from './volunteer.models.ts';

test('shift info exposes the session activity id for activity-scoped special checks', () => {
  assert.equal(mapVolunteerShiftInfo({ activity_id: 789, session_id: 12 }).activityId, 789);
  assert.equal(mapVolunteerShiftInfo({}).activityId, 0);
});
```

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/data/models/volunteer-shift-activity.test.mjs`
Expected: FAIL — property missing.

- [ ] **Step 3: Add `activityId` to the shift mapper**

In `volunteer.models.ts`, add `activityId: number` to `VolunteerShiftInfo` and `activityId: readNumber(source.activity_id)` to `mapVolunteerShiftInfo`. Run the test above → PASS.

- [ ] **Step 4: Implement the volunteer page**

Script: parse `activityId` from query. On `onLoad` call `loadStatus()` then start a **3s** `setInterval` poll while the page is visible (`onShow` resume / `onHide` pause / `onUnmounted` clear). `loadStatus()` calls `getVolunteerSpecialStatus(activityId)`; on 403/404 set a no-permission card; on other errors show `extractSpecialCheckMessage(error.data)`; on success set `status`, `activityTitle`, `totalMarked`. When `status.windowOpen` flips false, stop the scanner and show the closed-state card with last-known `total_marked`; no scanner while closed. Two tabs (`activeTab: 'scan' | 'manual'`):
  - Scan tab: on entering with an open window, create a single `new Html5Qrcode('special-check-qr-reader')` and `start({ facingMode: 'environment' }, { fps: 10, qrbox: 250 }, onDecode, () => {})`. `onDecode` uses a `busy` lock: set busy, `await scanSpecialQr(activityId, decodedText)`, set `resultBanner` from the mapped `ScanResult`, auto-dismiss with a `setTimeout` (cleared on unmount), then release busy. Pass `decodedText` unchanged. Catch `start()` rejection → `cameraError = true`, switch to manual tab with an inline notice ("Camera unavailable — mark manually instead."). `stop()`/`clear()` on unmount, on 400 scan response (window closed → `loadStatus()`), and on window close detected by the poll.
  - Manual tab: `manualQuery`, 300ms debounce (`setTimeout` handle cleared on unmount and re-entered), `q.length < 2` → no request + inline hint; `searchSpecialCheckStudents(activityId, q)` on debounce; result rows show name / university ID / `department·year`; selecting a row opens `uni.showModal({ title: 'Mark as Special?', content: 'Mark <name> as Special?' })`, on confirm `await markSpecialManually(activityId, student.universityId)` with actions disabled in flight; same result banner. Use `uni.showModal` (the repo has no `uni.showActionSheet` usage) as the confirm pattern; the spec's "confirm sheet" intent is satisfied by a blocking confirm dialog.
  - Result banner: use `scanStatusTone(result.status)` → `'success'` green for `MARKED`, `'info'` blue/grey for `ALREADY_MARKED`; always include the original `markedByName`/`markedAt` and the server `message` verbatim. Never a red error style for `ALREADY_MARKED`.
  - Header: activity title + `total_marked`.

- [ ] **Step 5: Implement template + styles**

Use `up-` components consistent with the repo (e.g. `up-tabs`/segmented buttons or a simple two-button tab row; `up-button`, `up-loading`), the shared card/`gradient-btn` styling from `volunteer-shift.vue`, and design tokens. Closed / no-permission / loading cards have no scanner markup. Manual-mark confirm and banners use the exact copy above. No attendance/stamp/certificate wording; never show the scanner when `windowOpen === false`.

- [ ] **Step 6: Verify**

Run: `npm run type-check`
Expected: PASS.
Run: `grep -nE "scanner\.start|facingMode|qrbox: 250|busy|qr_payload|\.stop\(\)|\.clear\(\)|activeTab = 'manual'|setInterval|clearInterval|scanStatusTone|extractSpecialCheckMessage" src/modules/volunteer/pages/special-check-scan.vue`
Expected: all present — confirms raw passthrough, busy lock, camera-fallback switch, 3s poll, cleanup, and neutral duplicate tone.
Run: `npm test`
Expected: PASS (all suites, including the new volunteer mapper test).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json src/app/data/models/volunteer.models.ts src/app/data/models/volunteer-shift-activity.test.mjs src/modules/volunteer/pages/special-check-scan.vue
git commit -m "feat(special-checks): volunteer scan screen with manual fallback"
```

---

### Task 7: President screen — window control and marks list

**Files:**
- Create: `src/modules/president/pages/president-special-checks.vue`

**Interfaces:**
- Consumes: `getSpecialCheckWindow`, `getSpecialChecks`, `openSpecialCheckWindow`, `closeSpecialCheckWindow` (Task 3); `windowPhase`, `extractSpecialCheckMessage`, types (Task 2); `onPullDownRefresh` from `@dcloudio/uni-app`.
- Produces: page at `APP_ROUTES.PRESIDENT_SPECIAL_CHECKS`, expecting `?activityId=N`; no exports.

- [ ] **Step 1: Implement the page script**

`activityId` from query. `loadAll()` runs `getSpecialCheckWindow` + `getSpecialChecks` in parallel; `onLoad` calls it, `onPullDownRefresh` calls it then `uni.stopPullDownRefresh()` in `finally`, and both open/close actions call it again (no auto-polling, no interval). `phase = computed(() => windowPhase(window))` → `'never' | 'open' | 'closed'` pill. `openWindow()` calls `openSpecialCheckWindow(activityId)`; on `ApiError.statusCode === 409` show a toast ("already open") then `loadAll()`, on other statuses show `extractSpecialCheckMessage(error.data)`. `requestClose()` shows `uni.showModal({ title: 'Close Special Check?', content: 'This invalidates all student QR codes immediately. Marks are kept.' })`; on confirm call `closeSpecialCheckWindow(activityId)`; `400` → refresh state + message; disable action buttons while `isActioning`. Marks list from `getSpecialChecks(activityId).checks`, newest first as returned.

- [ ] **Step 2: Implement template + styles**

Window status card with a pill labelled **Open / Closed / Never opened**, showing `opened_at`, `closed_at`, opener, `total_marked`; CTAs **"Open Special Check"** / **"Close Special Check"** with the confirm modal above. Marks section titled **"Marked students (N)"**; each row shows name, university ID, `department·year`, a method badge (`QR_SCAN` / `MANUAL`), `marked_at`, `marked_by_name`, and a muted "invalid" tag when `is_valid === false`; empty state when no checks. Use `up-` components and design tokens consistent with the president module; hand-roll a header (no `up-navbar` exists here). Neutral explainer *"An organizer-only flag for this activity"*. No attendance/stamp/certificate wording.

- [ ] **Step 3: Verify**

Run: `npm run type-check`
Expected: PASS.
Run: `grep -nE "onPullDownRefresh|setInterval|windowPhase|409|This invalidates all student QR codes immediately|is_valid|isValid|marked_by_name|markedByName" src/modules/president/pages/president-special-checks.vue`
Expected: pull-to-refresh, 409 handling, exact confirm copy, and all mark-row fields present; `setInterval` absent.
Run: `grep -n -A2 '"path": "modules/president/pages/president-special-checks"' src/pages.json`
Expected: the adjacent `style` line contains `"enablePullDownRefresh": true` (added in Task 4).

- [ ] **Step 4: Commit**

```bash
git add src/modules/president/pages/president-special-checks.vue
git commit -m "feat(special-checks): president window control and marks list"
```

---

### Task 8: Wire the three entry points and run final verification

**Files:**
- Modify: `src/modules/student/pages/activity-detail.vue`
- Modify: `src/modules/volunteer/pages/volunteer-shift.vue`
- Modify: `src/modules/president/pages/president-activity-detail.vue`

**Interfaces:**
- Consumes: the three `APP_ROUTES` constants (Task 4); `VolunteerShiftInfo.activityId` (Task 6); `isRegistered` computed in `activity-detail.vue`; `phase === 'active'` + `shiftInfo` in `volunteer-shift.vue`; `id` (activityId) in `president-activity-detail.vue`.
- Produces: three conditional entry points navigating with `?activityId=...`.

- [ ] **Step 1: Student entry on `activity-detail.vue`**

Add a navigation handler alongside `openProgress`/`openParticipants`:

```ts
function openSpecialCheck() {
  if (!activityId.value) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_SPECIAL_CHECK_QR)}?activityId=${activityId.value}`,
  });
}
```

Add an `action-card` (same markup as the "My Progress" card near line 1650) guarded by `v-if="isRegistered"`, title **"Special Check"**, sub *"An organizer-only flag for this activity"*, `@click="openSpecialCheck"`, `up-icon name="arrow-right"`.

- [ ] **Step 2: Volunteer entry on `volunteer-shift.vue`**

Add a handler that uses the shift info's activity id (never the session id):

```ts
function openSpecialCheck() {
  const id = shiftInfo.value?.activityId;
  if (phase.value !== 'active' || !id) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN)}?activityId=${id}`,
  });
}
```

Show a **"Special Check"** entry card/button in the active-shift view near the activity title (line ~816), guarded by `v-if="phase === 'active' && shiftInfo?.activityId"`. If the live `startVolunteerShift` response omits `activity_id`, the guard hides the entry rather than navigating with `0` — flag this for the manual check below. Use the same `action-card`/`gradient-btn` styling as the rest of the page.

- [ ] **Step 3: President entry on `president-activity-detail.vue`**

Reuse the page's existing `go(route, query)` helper (line 323) — no new navigation function is needed:

```html
<up-button :plain="true" :disabled="!id" @click="go(APP_ROUTES.PRESIDENT_SPECIAL_CHECKS, `activityId=${id}`)">Special Checks</up-button>
```

Add it to the `.links` button row at lines 486–495 (next to "Registrations" / "Attendance roster"). Add the same neutral explainer text used on the other entries where space allows.

- [ ] **Step 4: Full verification**

Run: `npm test`
Expected: PASS — all suites including `special-check.test.mjs`, `special-check.models.test.mjs`, `special-checks.api.test.mjs`, `volunteer-shift-activity.test.mjs`.
Run: `npm run type-check`
Expected: PASS.
Run: `grep -nE "STUDENT_SPECIAL_CHECK_QR|VOLUNTEER_SPECIAL_CHECK_SCAN|PRESIDENT_SPECIAL_CHECKS|openSpecialCheck|Special Check" src/modules/{student/pages/activity-detail.vue,volunteer/pages/volunteer-shift.vue,president/pages/president-activity-detail.vue} src/app/routes/app-routes.ts`
Expected: one correctly-named route + entry per role; no `sessionId` used in any special-check navigation URL.

Manual H5 pass against a mocked/live backend (check off in the spec's §9 integration checklist):
1. President open (`201`) / close (`200` with the exact confirm copy) / list; `409` toast + refresh; `400` nothing-to-close; pull-to-refresh.
2. Student: QR rotates on the 30s boundary with countdown, server-time driven; "Refresh now" issues a fresh secret; `400` shows the server message verbatim and no QR; reopening requires a refresh.
3. Volunteer: 3s status poll flips closed/open live; `ALREADY_MARKED` is a neutral info banner with original marker/time; camera denial switches to the manual tab; search under 2 chars makes no request and sends `student_number`; in-flight actions disabled; scanner stopped on unmount. Also open the page inside the WeChat webview (especially iOS): if `getUserMedia` is restricted, the manual fallback must still work — native `uni.scanCode` is explicitly out of scope for this pass.
4. On the live backend, confirm `startVolunteerShift` includes `activity_id`; if it does not, supply the activity id to `volunteer-shift.vue` via a query param from the pages that know it before relying on the Special Check entry (this is the Review Focus #1 risk).

- [ ] **Step 5: Commit**

```bash
git add src/modules/student/pages/activity-detail.vue src/modules/volunteer/pages/volunteer-shift.vue src/modules/president/pages/president-activity-detail.vue
git commit -m "feat(special-checks): add role entry points and verify full flow"
```
