# TPNS Android Push Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add TPNS push to the Android build (account-bound to the CAMS user, with all five vendor channels designed in) without changing H5/Webpushr or storing device tokens in the backend.

**Architecture:** A uni-app native plugin (`cams-tpns`) wraps the official TPNS Android SDK and its vendor-channel SDKs, exposing a small JS bridge. A thin APP-PLUS-only TS service mirrors the Webpushr identity hooks, binding `account = CAMS User.id` on login and unbinding on logout. Native delivery is built and verified through a custom HBuilderX debug base; the CAMS backend contract is documented but not implemented here.

**Tech Stack:** uni-app 3 (Vue 3, App-Plus), HBuilderX Linux CLI cloud packaging, TPNS Android SDK `1.4.4.12-release`, Node's built-in `node:test` (with TypeScript type stripping), Vue 3.

**Spec:** `docs/superpowers/specs/2026-11-19-tpns-android-push-design.md`

## Global Constraints

- Android (APP-PLUS) only; H5 push remains Webpushr. H5 bundle must contain no TPNS bridge code.
- TPNS app: `Campusly Native-Android`; package `com.campusly.app`; AccessID `1530005960`; region `app-hongkong-1` (international console).
- TPNS SDK version is pinned to `1.4.4.12-release`.
- Client config contains only `access_id` + `access_key`; the SecretKey is server-side only and must never enter this repo.
- Native plugin id is `cams-tpns`; TPNS account is `String(User.id)`.
- Vendor channels: Mi, HUAWEI, OPPO, Vivo, Honor. Console settings: **Action upon Click = Open app**, **Channel ID empty**.
- `tpns-configs.json` lives in an untracked path (`hbuilderx/secrets/`) and is re-downloaded from the TPNS console after any vendor-channel change.
- No raw device token is persisted by the CAMS backend; backend sends by TPNS account.
- Verification gates: `npm test`, `npm run type-check`, `npm run build:h5`, `npm run build:android`, and a real-device checklist.

## Review Focus

- **Native plugin missing (H5 or standard base) must be a no-op, not a crash.** Pinned by Task 2 test `initTpns is a no-op when the plugin is unavailable`.
- **Auth resolving before SDK registration must still bind the user.** Pinned by Task 2 test `a bind requested before registration is applied when init succeeds`.
- **Logout / account switch on a shared device must unbind the previous account.** Pinned by Task 3 tests in `auth.store.test.mjs`.
- **A tap payload with an external or malformed `url` must never navigate off-app.** Pinned by Task 3 test `routeTpnsMessage never navigates to an external url`.
- **Secrets (`tpns-configs.json`, access key) must never be committed.** Pinned by Task 1 test `gitignore ignores the untracked TPNS secrets path` and Task 4 artifact test.

---

### Task 1: Native plugin contract and credential hygiene

**Files:**
- Create: `nativeplugins/cams-tpns/package.json`
- Create: `nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns/TpnsModule.java` (stub)
- Modify: `.gitignore` (append only)
- Test: `tests/tpns-plugin.test.mjs`

**Interfaces:**
- Produces: plugin id `cams-tpns`; field `tpnsSdkVersion: '1.4.4.12-release'`; bridge methods `init`, `getToken`, `bindAccount`, `unbindAccount`, `onMessage`; ignored secrets path `hbuilderx/secrets/`.

- [ ] **Step 1: Write the failing test**

```js
// tests/tpns-plugin.test.mjs — assertions to pin (test names are part of the deliverable)
test('plugin declares the agreed id and pinned SDK version', () => {
  const pkg = JSON.parse(readFileSync('nativeplugins/cams-tpns/package.json', 'utf8'));
  assert.equal(pkg.id, 'cams-tpns');
  assert.ok(pkg.platforms.includes('android'));
  assert.equal(pkg.tpnsSdkVersion, '1.4.4.12-release');
});
test('bridge stub declares every JS method the service calls', () => {
  const src = readFileSync('nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns/TpnsModule.java', 'utf8');
  for (const method of ['init', 'getToken', 'bindAccount', 'unbindAccount', 'onMessage']) {
    assert.match(src, new RegExp(method));
  }
});
test('gitignore ignores the untracked TPNS secrets path', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /hbuilderx\/secrets\//);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/tpns-plugin.test.mjs`
Expected: FAIL (module/package files missing).

- [ ] **Step 3: Create the plugin metadata, bridge stub, and gitignore entry**

Plugin `package.json`: include the fields the installed `@dcloudio` uni-app native-plugin spec requires for Android, plus the three asserted fields above. Bridge stub: a `TpnsModule` class with methods `init(options, callback)`, `getToken(callback)`, `bindAccount(account, callback)`, `unbindAccount(account, callback)`, `onMessage(handler)` — empty bodies that return success-shaped results. Append `hbuilderx/secrets/` to `.gitignore` without altering existing entries.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/tpns-plugin.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add nativeplugins/cams-tpns tests/tpns-plugin.test.mjs .gitignore
git commit -m "feat(tpns): scaffold native plugin contract and ignore secrets"
```

---

### Task 2: Platform-guarded TPNS client service

**Files:**
- Create: `src/app/core/services/tpns.service.ts`
- Create: `src/app/core/services/tpns.service.test.mjs`

**Interfaces:**
- Consumes: plugin id `cams-tpns` and bridge methods from Task 1.
- Produces (exact signatures):
  - `type TpnsPayload = { type: 'activity' | 'attendance' | 'general'; id?: number | string; url?: string }`
  - `type TpnsMessage = { kind: 'click' | 'receive'; payload: TpnsPayload | null }`
  - `setTpnsMessageHandler(handler: (message: TpnsMessage) => void): void`
  - `initTpns(): boolean`
  - `bindTpnsUser(user: { id?: string | number } | null | undefined): boolean`
  - `unbindTpnsUser(): void`
  - `getBoundTpnsAccount(): string | null`
  - `tpnsRetryDelayMs(attempt: number): number` → `500` for attempt 1, `1000` for attempt 2, `0` when exhausted (max 3 attempts).
- Native callback result shape: `{ success: boolean; error?: string }`.
- Module state lives on `globalThis.__CAMS_TPNS_STATE__` (mirrors the `window.__CAMS_CURRENT_USER__` pattern) so tests can reset it; persisted account key is `cams_tpns_account` via `uni.getStorageSync` / `uni.setStorageSync` / `uni.removeStorageSync`.

- [ ] **Step 1: Write the failing tests**

```js
// src/app/core/services/tpns.service.test.mjs — test names + assertions
// install a fake `uni` with requireNativePlugin/getSystemInfoSync/storage, and a
// fake plugin that records every call in `calls`, exposes `lastBindCallback`
// (the bindAccount callback), and `completePendingInit(result)` (the init callback).
// By default init/bindAccount/unbindAccount call back with { success: true }.
test('initTpns is a no-op when uni is unavailable', () => {
  delete globalThis.uni;
  assert.equal(initTpns(), false);
});
test('initTpns is a no-op when the plugin is unavailable', () => {
  installUni({ plugin: null });
  assert.equal(initTpns(), false);
});
test('initTpns is a no-op on a non-Android platform', () => {
  installUni({ platform: 'ios' });
  assert.equal(initTpns(), false);
});
test('initTpns initializes the plugin and registers the message callback', () => {
  const { calls } = installUni();
  assert.equal(initTpns(), true);
  assert.deepEqual(calls[0], ['init', { debug: false }]);
  assert.equal(calls[1][0], 'onMessage');
});
test('bindTpnsUser binds the CAMS user UUID as the TPNS account', () => {
  const { calls, plugin } = installUni();
  initTpns();
  assert.equal(bindTpnsUser({ id: UUID }), true);
  assert.deepEqual(calls.at(-1), ['bindAccount', UUID]);
  plugin.lastBindCallback({ success: true });
  assert.equal(getBoundTpnsAccount(), UUID);
});
test('bindTpnsUser ignores a user without an id', () => {
  const { calls } = installUni();
  initTpns();
  assert.equal(bindTpnsUser({}), false);
  assert.equal(calls.some(([name]) => name === 'bindAccount'), false);
});
test('bindTpnsUser rebinds on account switch and persists the account', () => {
  const { calls, storage } = installUni();
  initTpns();
  bindTpnsUser({ id: UUID_A });
  bindTpnsUser({ id: UUID_B });
  assert.deepEqual(calls.filter(([n]) => n === 'bindAccount').map(([, a]) => a), [UUID_A, UUID_B]);
  assert.equal(storage.cams_tpns_account, UUID_B);
});
test('unbindTpnsUser unbinds the stored account and clears it', () => {
  const { calls, storage } = installUni();
  initTpns();
  bindTpnsUser({ id: UUID });
  unbindTpnsUser();
  assert.deepEqual(calls.at(-1), ['unbindAccount', UUID]);
  assert.equal(getBoundTpnsAccount(), null);
  assert.equal(storage.cams_tpns_account, undefined);
});
test('unbindTpnsUser is a no-op when nothing is bound', () => {
  const { calls } = installUni();
  initTpns();
  unbindTpnsUser();
  assert.equal(calls.some(([name]) => name === 'unbindAccount'), false);
});
test('a bind requested before registration is applied when init succeeds', () => {
  const { calls, plugin } = installUni({ initSucceeds: false });
  initTpns();
  bindTpnsUser({ id: UUID });
  plugin.completePendingInit({ success: true });
  assert.deepEqual(calls.filter(([n]) => n === 'bindAccount').map(([, a]) => a), [UUID]);
});
test('tpnsRetryDelayMs backs off 500ms then 1000ms and then stops', () => {
  assert.equal(tpnsRetryDelayMs(1), 500);
  assert.equal(tpnsRetryDelayMs(2), 1000);
  assert.equal(tpnsRetryDelayMs(3), 0);
});
test('initTpns retries at most three times and never throws on a plugin error', () => {
  // stub globalThis.setTimeout to collect delays and run callbacks synchronously
  const capturedDelays = [];
  const { calls, plugin } = installUni({ initSucceeds: false });
  assert.equal(initTpns(), false);
  plugin.completePendingInit({ success: false }); // attempt 1 fails
  plugin.completePendingInit({ success: false }); // attempt 2 fails
  assert.deepEqual(capturedDelays, [500, 1000]);
});
test('a plugin exception never propagates', () => {
  const { plugin } = installUni();
  plugin.bindAccount = () => { throw new Error('native crash'); };
  initTpns();
  assert.doesNotThrow(() => bindTpnsUser({ id: UUID }));
  assert.equal(bindTpnsUser({ id: UUID }), false);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/services/tpns.service.test.mjs`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/app/core/services/tpns.service.ts`**

Use `// #ifdef APP-PLUS` around all native calls, plus runtime guards (`typeof uni === 'undefined'`, platform check, `requireNativePlugin('cams-tpns')`). Wrap every native call in `try/catch`; return `false` on any failure. In `initTpns`, register `onMessage` once, call `init({ debug: false }, cb)`, and on success apply a deferred bind from storage. On a failed init, schedule up to 3 attempts using `globalThis.setTimeout` with `tpnsRetryDelayMs(attempt)`; stop at 0. Store state on `globalThis.__CAMS_TPNS_STATE__` so tests can reset it with `delete`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/services/tpns.service.test.mjs`
Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add src/app/core/services/tpns.service.ts src/app/core/services/tpns.service.test.mjs
git commit -m "feat(tpns): add platform-guarded account-binding service"
```

---

### Task 3: App lifecycle, auth hooks, and tap routing

**Files:**
- Create: `src/app/core/services/tpns-navigation.ts`
- Create: `src/app/core/services/tpns-navigation.test.mjs`
- Create: `src/app/store/auth.store.test.mjs`
- Modify: `src/App.vue`, `src/app/data/api/auth.api.ts`, `src/app/data/api/auth.api.test.mjs`, `src/app/store/auth.store.ts`

**Interfaces:**
- Consumes: `initTpns`, `setTpnsMessageHandler`, `bindTpnsUser`, `unbindTpnsUser`, `TpnsMessage`, `TpnsPayload` from Task 2; `APP_ROUTES`, `toPageUrl` from `src/app/routes/app-routes.ts`.
- Produces: `routeTpnsMessage(message: TpnsMessage, navigate: (url: string) => void): void`.
- Routing rules: only `kind === 'click'` navigates; `activity` + id → `toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL) + '?id=' + encodeURIComponent(id)`; `attendance` → `toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION)`; everything else → `toPageUrl(APP_ROUTES.STUDENT_HOME)`; `url` is never used as a navigation target.

- [ ] **Step 1: Write the failing navigation tests**

```js
// src/app/core/services/tpns-navigation.test.mjs
test('a click on an activity routes to the activity detail', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'activity', id: 42 } }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/activity-detail?id=42']);
});
test('a click on attendance routes to the confirmation page', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'attendance' } }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/attendance-confirmation']);
});
test('an unknown or missing payload routes home', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'general' } }, (u) => urls.push(u));
  routeTpnsMessage({ kind: 'click', payload: null }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/home', '/modules/student/pages/home']);
});
test('a receive event does not navigate', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'receive', payload: { type: 'activity', id: 42 } }, (u) => urls.push(u));
  assert.deepEqual(urls, []);
});
test('routeTpnsMessage never navigates to an external url', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'general', url: 'https://evil.test/x' } }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/home']);
});
```

- [ ] **Step 2: Run the navigation tests to verify they fail**

Run: `node --test src/app/core/services/tpns-navigation.test.mjs`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/app/core/services/tpns-navigation.ts`**

Import `TpnsPayload` and `TpnsMessage` from `tpns.service.ts`; do not redefine them. Implement `routeTpnsMessage` using only the rules above. Do not call `uni` directly — accept the `navigate` callback so the function stays testable.

- [ ] **Step 4: Wire the app lifecycle and auth hooks**

In `App.vue` `onLaunch`: call `initTpns()`, then `setTpnsMessageHandler((message) => routeTpnsMessage(message, (url) => uni.reLaunch({ url })))`. Guard both calls with `// #ifdef APP-PLUS`. In `auth.api.ts`, import `bindTpnsUser` and call it next to each `rememberWebpushrUser(profile)`. In `auth.store.ts`, import `unbindTpnsUser` and call it next to each `rememberWebpushrUser(null)` (both `login` and `logout`).

- [ ] **Step 5: Extend `auth.api.test.mjs` with TPNS binding assertions**

Add a stub `const tpns = { bindTpnsUser }` to the transpile harness's `require` map for `@/app/core/services/tpns.service`. Add two tests mirroring the existing Webpushr ones: `meRequest binds the returned user UUID as the TPNS account` and `updateProfileRequest rebinds the TPNS account`. Assert the stub records `[[UUID]]`.

- [ ] **Step 6: Create `auth.store.test.mjs` for unbind-on-identity-clear**

Use the same `ts.transpileModule` + stubbed `require` harness as `auth.api.test.mjs`. Stub `vue` (`ref` returns `{ value }`, `computed` returns `{ value }`), `webpushr.service`, `tpns.service`, `token.service`, `pending-verification.service`, `president-shortcut.service`, and `auth.api`. Assert: `logout()` calls `unbindTpnsUser()` exactly once; `login()` calls it once; `hydrateSessionFromServer()` with a valid user calls `meRequest` through the api stub and stores the returned user. TPNS binding on identity resolution is covered by the auth.api tests in Step 5.

- [ ] **Step 7: Run all touched tests to verify they pass**

Run: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/app/core/services/tpns-navigation.test.mjs src/app/core/services/tpns.service.test.mjs src/app/data/api/auth.api.test.mjs src/app/store/auth.store.test.mjs`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/app/core/services/tpns-navigation.ts src/app/core/services/tpns-navigation.test.mjs \
  src/app/store/auth.store.test.mjs src/App.vue src/app/data/api/auth.api.ts \
  src/app/data/api/auth.api.test.mjs src/app/store/auth.store.ts
git commit -m "feat(tpns): wire lifecycle, auth bindings and tap routing"
```

---

### Task 4: Manifest, build config, artifact test, and docs

**Files:**
- Modify: `src/manifest.json`, `hbuilderx/android-pack.json`, `package.json`, `docs_to_read/guides/android-build.md`
- Create: `tests/tpns-build.test.mjs`, `docs_to_read/guides/tpns-android-push.md`

**Interfaces:**
- Consumes: plugin id `cams-tpns` (Task 1), service signatures (Task 2).
- Produces: manifest declaration `app-plus.nativePlugins['cams-tpns']`; npm script `test:tpns`; documented custom-base and release packaging commands.

- [ ] **Step 1: Write the failing artifact test**

```js
// tests/tpns-build.test.mjs (run after `npm run build:h5`)
test('manifest declares the cams-tpns native plugin', () => {
  const raw = readFileSync('src/manifest.json', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const manifest = JSON.parse(raw);
  assert.ok(manifest['app-plus'].nativePlugins['cams-tpns']);
});
test('gitignore keeps TPNS secrets out of the repo', () => {
  assert.match(readFileSync('.gitignore', 'utf8'), /hbuilderx\/secrets\//);
});
test('App.vue initializes TPNS and registers the tap handler on launch', () => {
  const src = readFileSync('src/App.vue', 'utf8');
  assert.match(src, /initTpns\(\)/);
  assert.match(src, /setTpnsMessageHandler\(/);
});
test('H5 bundle contains no TPNS bridge code', () => {
  // read every .js file under dist/build/h5/assets, concatenate, and assert
  // it does not include 'cams-tpns' or 'requireNativePlugin'
});
```

- [ ] **Step 2: Run the artifact test to verify it fails**

Run: `npm run build:h5 && node --test tests/tpns-build.test.mjs`
Expected: FAIL (manifest/plugin declarations missing).

- [ ] **Step 3: Declare the plugin and add the test script**

Add `app-plus.nativePlugins: { "cams-tpns": {} }` to `src/manifest.json` (verify the exact key shape against the installed `@dcloudio` native-plugin spec before editing). Add `"test:tpns": "npm run build:h5 && node --test tests/tpns-build.test.mjs"` to `package.json` scripts. Confirm the H5 build remains free of TPNS code.

- [ ] **Step 4: Determine and document packaging modes**

Run `cli pack --help` (and consult the DCloud Linux CLI docs) to determine how this CLI selects a custom debug base vs. release cloud packaging with a native plugin. Record the exact commands in `docs_to_read/guides/android-build.md`; keep `hbuilderx/android-pack.json` as the release profile and add a separate debug-base profile only if the CLI requires one. Checkable result: the guide contains a command that successfully produces a custom debug base.

- [ ] **Step 5: Write the TPNS guide**

`docs_to_read/guides/tpns-android-push.md` must contain: the untracked config path and re-download rule; console settings (Action upon Click = Open app, empty Channel ID, all five vendor channels); the `TpnsPayload` shape; the backend send-by-account contract (`audience_type: "account"`, `account_list: [String(User.id)]`, `platform: "android"`, `message: { title, content, payload }`, AK/SK server-side only); and a troubleshooting list (token missing, account not bound, vendor channel inactive).

- [ ] **Step 6: Run the artifact test to verify it passes**

Run: `npm run test:tpns`
Expected: PASS (4 tests).

- [ ] **Step 7: Run the full offline gates**

Run: `npm test && npm run type-check && npm run build:android`
Expected: PASS (existing suite stays green, type-check clean, Android bundle builds).

- [ ] **Step 8: Commit**

```bash
git add src/manifest.json hbuilderx/android-pack.json package.json \
  docs_to_read/guides/android-build.md docs_to_read/guides/tpns-android-push.md \
  tests/tpns-build.test.mjs
git commit -m "feat(tpns): declare native plugin, document packaging and backend contract"
```

---

### Task 5: Native bridge implementation and device verification

**Files:**
- Modify: `nativeplugins/cams-tpns/android/src/main/java/com/campusly/tpns/TpnsModule.java`
- Create/add: Android dependency declarations and required manifest entries under `nativeplugins/cams-tpns/android/`
- Modify (untracked): `hbuilderx/secrets/tpns-configs.json` — copy from the user-supplied attachment; **never commit**

**Interfaces:**
- Consumes: bridge method signatures from Task 1; config path and packaging commands from Task 4.
- Produces: a working custom debug base in which `initTpns()` succeeds, a token is obtained, and `bindAccount(User.id)` succeeds.

- [ ] **Step 1: Verify the SDK integration surface against current Tencent docs**

For SDK `1.4.4.12-release`, record in `docs_to_read/guides/tpns-android-push.md` the exact AAR/dependency names, the way `tpns-configs.json` is loaded (assets vs. manifest meta-data vs. init API), required permissions, the `bindAccount`/`unbindAccount` calls, and the regional endpoint for `app-hongkong-1`. Also check whether Campusly already has a privacy/notification-consent flow: if it does, gate native init on it; if it does not, document that as a prerequisite rather than adding a new consent UI. Checkable result: the guide lists concrete artifact names and config keys, not placeholders.

- [ ] **Step 2: Implement the bridge methods**

Implement `init(options, callback)`, `getToken(callback)`, `bindAccount(account, callback)`, `unbindAccount(account, callback)`, and `onMessage(handler)` in `TpnsModule.java` using the verified APIs. Every callback returns `{ success, error? }` as declared in Task 2. Normalize native click events into `TpnsMessage` (`kind: 'click' | 'receive'`, `payload: TpnsPayload | null`). Never log or return the SecretKey.

- [ ] **Step 3: Inject the config at packaging time**

Copy the supplied `tpns-configs.json` into `hbuilderx/secrets/` (untracked). Wire the packaging step so the config lands where SDK 1.4.4.12-release expects it in the built app. Verify with `git status` that no config/secrets file is tracked.

- [ ] **Step 4: Build and install a custom debug base**

Follow the Task 4 guide. Checkable result: the HBuilderX CLI reports a successful custom-base build and the base installs on a connected Android device.

- [ ] **Step 5: Verify registration and binding on-device**

Run the app with a test user. Checkable result: debug logs show a TPNS token obtained and `bindAccount` succeeding with the test user's UUID; `initTpns()` returns true.

- [ ] **Step 6: Commit native source only**

```bash
git add nativeplugins/cams-tpns
git commit -m "feat(tpns): implement native bridge and config injection"
```
Verify `git ls-files | grep tpns-configs` returns nothing before committing.

---

### Task 6: Vendor channel activation (gated on credentials)

**Files:**
- Modify: `nativeplugins/cams-tpns/android/` (vendor SDK dependencies + config), `hbuilderx/secrets/tpns-configs.json` (untracked), `docs_to_read/guides/tpns-android-push.md`

**Interfaces:**
- Consumes: working bridge from Task 5; vendor AppId/AppKey/AppSecret supplied by the user.
- Produces: all five vendor channels active in the console and verified on-brand devices; TPNS channel remains the fallback.

- [ ] **Step 1: Activate each vendor in the TPNS console**

For Mi, HUAWEI, OPPO, Vivo, and Honor: register `com.campusly.app` on the vendor platform, enter its AppId/AppKey/AppSecret in the TPNS console panel, set **Action upon Click = Open app**, leave **Channel ID empty**, and save. This step is blocked until the user supplies each vendor's credentials; record which vendors remain pending in the guide.

- [ ] **Step 2: Add vendor SDKs to the plugin**

Add Tencent's vendor-channel SDK artifacts for the activated vendors, plus each vendor's required permissions/meta-data and any vendor-specific files (e.g. Huawei `agconnect-services.json`). Keep vendor secrets in the untracked config only.

- [ ] **Step 3: Re-download and verify the config**

Re-download `tpns-configs.json` from the TPNS console into `hbuilderx/secrets/`. Checkable result: the new file contains vendor channel config and is still untracked (`git status` shows no tracked config file).

- [ ] **Step 4: Rebuild and verify on-brand devices**

Rebuild the custom base and install on devices from each enabled brand. Checkable result: TPNS diagnostics show the vendor channel selected and a notification arrives with the app killed; if a vendor is not activated, delivery falls back to the TPNS channel and the app still starts normally.

- [ ] **Step 5: Commit the native config changes**

```bash
git add nativeplugins/cams-tpns docs_to_read/guides/tpns-android-push.md
git commit -m "feat(tpns): activate vendor push channels"
```
Verify no secrets or config files are staged.

---

### Task 7: Final verification and handoff

**Files:**
- No source changes expected unless verification finds a defect.

**Interfaces:**
- Consumes: all prior tasks.

- [ ] **Step 1: Run every offline gate**

Run: `npm test && npm run test:tpns && npm run type-check && npm run build:h5 && npm run build:android`
Expected: all PASS.

- [ ] **Step 2: Complete the real-device checklist from the spec**

Confirm: token + binding; foreground/background/killed delivery; tap routing for activity/attendance/unknown; logout unbind and no cross-user delivery; H5 unaffected; each vendor brand (or documented fallback).

- [ ] **Step 3: Confirm secret hygiene**

Run: `git ls-files | grep -E 'tpns-configs|secrets/' || echo 'clean'`
Expected: `clean`. Also confirm the backend team has the documented send-by-account contract and the server-side SecretKey (never in this repo).
