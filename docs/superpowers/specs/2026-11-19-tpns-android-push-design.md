# TPNS Android Push — Design Spec

**Date:** 2026-11-19
**Status:** Approved for implementation planning (design approved in chat; written spec pending user review)
**Scope:** Android (APP-PLUS) only. H5 browser push (Webpushr) is unchanged.

## 1. Context and goal

Campusly is a uni-app (Vue 3) project. Its H5 build uses Webpushr, tagging each
browser subscriber with a `cams_user_id` attribute so the CAMS backend can send
targeted pushes. The Android build is packaged through HBuilderX cloud packaging
with a standard base (`hbuilderx/android-pack.json`, `iscustom: false`) and has no
native Gradle project.

The user has an existing Tencent Cloud TPNS application (`Campusly Native-Android`,
package `com.campusly.app`, AccessID `1530005960`, region `app-hongkong-1` on the
international console) and supplied a `tpns-configs.json` with the client
`access_id` / `access_key` for SDK version `1.4.4.12-release`. The server-side
SecretKey is not in that file and remains backend-only. The goal is to make the Android app receive TPNS pushes
targeted at the signed-in CAMS user, **without storing raw device tokens in the
CAMS backend** — the TPNS equivalent of Webpushr's `cams_user_id` attribute is
TPNS **account binding**, with the account name set to the CAMS `User.id`.

uni-app's built-in push is uni-push 2.0 (DCloud/GeTui), not TPNS. TPNS therefore
requires native capability. The approved route is **Route A: a uni-app native
plugin wrapping the official TPNS Android SDK**, with a custom debug base for
device testing and a plugin-inclusive cloud packaging profile for release.

### Goals
- Android app registers with TPNS and binds `account = CAMS User.id`.
- Identity changes rebind; logout unbinds (no cross-user delivery on shared devices).
- Plugin includes vendor channels for Mi, HUAWEI, OPPO, Vivo, and Honor, improving
  arrival rate when the app is killed; TPNS's own channel remains the fallback.
- Backend can send user-targeted Android pushes by TPNS account (contract documented here; backend code is out of scope).
- H5 behavior, existing auth flow, and existing tests remain unaffected.

### Non-goals
- Backend implementation (separate repo/team).
- iOS push, Webpushr replacement. Vendor channels are designed in, but enabling
  each one is gated on the vendor credentials being supplied (see §7).
- Changing the project to a standalone Gradle app.

## 2. Architecture

```
TPNS Android SDK + vendor channel SDKs
(Mi / HUAWEI / OPPO / Vivo / Honor)
        │  bridged by
nativeplugins/cams-tpns/  (uni-app native module: register / bindAccount /
        │                  unbindAccount / getToken / onMessage event)
        │  uni.requireNativePlugin('cams-tpns')
src/app/core/services/tpns.service.ts  (platform guard, identity hooks)
        │  init on App.vue onLaunch; bind/unbind on identity change
CAMS auth flow (auth.api.ts / auth.store.ts)
        │
Tencent Cloud TPNS  ←── backend sends REST, audience_type=account
```

Key properties:
- **Single codebase.** No new build pipeline/repo; HBuilderX CLI packaging stays.
- **Compile-time isolation.** All client code is wrapped in `#ifdef APP-PLUS` so
  the H5 build never bundles or calls TPNS APIs. Runtime guards are added as a
  second line of defense (`uni.requireNativePlugin` may be absent on a standard base).
- **Non-fatal.** Push setup failures never block authentication or app startup.

## 3. Components and files

### 3.1 Native plugin — `nativeplugins/cams-tpns/`
- `package.json` — plugin id `cams-tpns`, name, version, `platforms: ["android"]`.
  Pin the TPNS SDK version to `1.4.4.12-release` (from `tpns-configs.json`).
- `android/` — TPNS SDK AAR for `1.4.4.12-release` (or a declared Gradle dependency
  per uni-app plugin spec) plus the bridge module implementing these JS methods:
  - `init(options)` — initialize with `access_id` / `access_key`, set debug flag
    and notification channel config; register push.
  - `getToken(callback)` — return the TPNS access token (diagnostics only; not sent to CAMS).
  - `bindAccount(account, callback)` / `unbindAccount(account, callback)`.
  - `onMessage(handler)` — native → JS event for received/tapped notifications.
- **Vendor channels:** include Tencent's vendor-channel SDKs/AARs for Mi, HUAWEI,
  OPPO, Vivo, and Honor, plus each vendor's required manifest meta-data/permissions
  and any vendor-specific files (e.g. Huawei `agconnect-services.json`). Exact
  artifacts and config keys must be verified against Tencent's current docs for
  SDK 1.4.4.12-release before implementation.
- **Config placement risk:** the console's Quick Integration assumes a native
  Gradle `app/` module and asks for `tpns-configs.json` at that module's root. This
  project has no such module. The plugin must replicate the effect — bundle the
  config in plugin assets and/or set the equivalent manifest meta-data / call the
  SDK init API — verified against SDK 1.4.4.12-release before client code is written.
  After vendor channels are enabled in the TPNS console, `tpns-configs.json` must be
  re-downloaded — the new copy carries vendor channel config and replaces the old one.
- Add TPNS-required permissions and `POST_NOTIFICATIONS` (Android 13+) to the
  plugin's Android manifest; they merge into the app manifest at packaging time.
- Credentials: keep the supplied `tpns-configs.json` in an untracked local path
  (add it to `.gitignore`, e.g. `hbuilderx/secrets/tpns-configs.json`) and copy it
  into plugin assets only at packaging time. The client config contains only
  `access_id` + `access_key` (public client identifiers); the SecretKey is **not**
  present and remains server-side. Never commit config files, secrets, or keystores.

### 3.2 Manifest — `src/manifest.json`
- Add `app-plus.nativePlugins` declaring `cams-tpns` (exact key shape verified
  against the installed `@dcloudio` uni-app version's manifest schema before editing).
- Verify TPNS permissions are present in `app-plus.distribute.android.permissions`.
- Add vendor-channel permissions and meta-data (AppId / AppKey / AppSecret for each
  vendor) as required by the verified SDK config; keep vendor secrets in the
  untracked config rather than in tracked manifest files where possible.

### 3.3 Client service — `src/app/core/services/tpns.service.ts` (new)
Mirrors `webpushr.service.ts`:
- `initTpns(): boolean` — guarded by `#ifdef APP-PLUS`; calls `init` + `onMessage`;
  returns `false` off-app or if the plugin/SDK is unavailable.
- `bindTpnsUser(user: { id?: string | number } | null | undefined): boolean` —
  binds `String(user.id)` when a valid id exists; rebind on identity change.
- `unbindTpnsUser(): void` — unbinds the previously bound account (tracked in a
  module-level variable + storage so it survives app restarts).
- Maintains `CURRENT_TPNS_ACCOUNT` alongside the existing `__CAMS_CURRENT_USER__`
  pattern so late SDK readiness can re-apply the binding.
- Registration retries: bounded exponential backoff (max 3 attempts); no blocking.

### 3.4 App lifecycle — `src/App.vue`
- In `onLaunch`: call `initTpns()`, then bind the currently stored user if present.
- Register the notification tap handler; map typed payloads to existing routes via
  `APP_ROUTES` / `toPageUrl` (see §4).

### 3.5 Auth integration — `src/app/data/api/auth.api.ts`, `src/app/store/auth.store.ts`
- Call `bindTpnsUser(profile)` wherever `rememberWebpushrUser(profile)` is called
  (`meRequest`, `updateProfileRequest`).
- Call `unbindTpnsUser()` wherever `rememberWebpushrUser(null)` is called (logout paths).

### 3.6 Build config and docs
- `hbuilderx/android-pack.json` — determine and apply the correct profile for
  (a) custom debug base and (b) release cloud packaging with the plugin included.
  Verify how the Linux CLI expresses custom-base vs release packaging.
- `docs_to_read/guides/android-build.md` — document custom base creation, plugin
  packaging, credential injection, and device verification.
- A new short TPNS guide (same docs folder) — backend send-by-account contract,
  payload shape, troubleshooting.

## 4. Data flow and backend contract

### 4.1 Client flow
1. `App.vue onLaunch` → `initTpns()`: load plugin, init SDK with `access_id` /
   `access_key` from `tpns-configs.json`, register push.
2. On registration success → `bindAccount(account = String(User.id))`.
3. `meRequest` / profile update → rebind to current user (handles account switching).
4. Logout / identity cleared → `unbindAccount(previous)`.
5. TPNS notification received/tapped → plugin event → JS handler → route by payload.

### 4.2 Tap payload contract (initial version)
```ts
type TpnsPayload = {
  type: 'activity' | 'attendance' | 'general';
  id?: number | string;   // activity/session id when applicable
  url?: string;           // reserved, validated against internal routes only
};
```
- `activity` → student activity detail page; `attendance` → attendance page;
  anything unknown → app home. Never navigate to arbitrary external URLs.
- In the TPNS console, set **Action upon Click = "Open app"** and leave **Channel ID**
  empty, so tap routing is fully controlled in-app by this payload contract.

### 4.3 Backend send contract (documented, not implemented here)
- Use the TPNS server-side REST API with AK/SK held **server-side only**:
  - `audience_type: "account"`
  - `account_list: [String(User.id)]`
  - `platform: "android"`
  - `message: { title, content, payload: TpnsPayload }`
- Endpoint path, API version, and signing follow Tencent's current server API docs.
- This mirrors Webpushr's attribute targeting without persisting device tokens.

## 5. Error handling, permissions, security

- No plugin / non-APP-PLUS / SDK init failure → service returns `false`; app continues.
- Registration failure → bounded retry; account binding retries after a successful
  registration (handles the case where auth resolves before the SDK is ready).
- Android 13+ notification permission is requested before init; init is gated on any
  existing privacy-consent flow (confirm whether Campusly has one; if not, document
  that as a prerequisite rather than adding an unrelated consent UI).
- Client credentials handling: supplied `tpns-configs.json` stays in an untracked
  local path and is injected at packaging time; never commit it. It contains only
  `access_id` + `access_key`; the SecretKey is server-side only. Verify current
  Tencent guidance and regional endpoints for `app-hongkong-1`.
- Account length: CAMS user ids are UUIDs (~36 chars), within typical TPNS account
  limits; verify the exact limit in the SDK docs.
- Vendor channels add their own permission sets and, for Huawei, a service config
  file; verify they merge cleanly in HBuilderX cloud packaging before relying on them.

## 6. Testing and verification

### Automated
- `src/app/core/services/tpns.service.test.mjs` — mock `uni.requireNativePlugin` and
  identity changes; cover: no-op off APP-PLUS, bind on valid user, ignore missing id,
  rebind on change, unbind on logout, bounded retry, non-fatal failure.
- `tests/tpns-build.test.mjs` — assert `src/manifest.json` declares the plugin, the
  plugin directory/metadata exists, and the H5 build output does not contain TPNS
  bridge code (compile-time isolation).
- Full existing suite (`npm test`), `npm run type-check`, `npm run build:h5`,
  `npm run build:android` must pass.

### Manual device checklist (required — CI has no device)
1. Build custom debug base with plugin; install on a real Android device.
2. Confirm token obtained and account bound (debug logs only).
3. Backend sends by account → notification received in foreground, background, and
   app-killed states (subject to vendor battery policies).
4. Tap routes correctly for `activity`, `attendance`, and unknown payloads.
5. Logout unbinds; a second account on the same device does not receive the first
   user's pushes.
6. H5 build still uses Webpushr and is unaffected.
7. On devices from each enabled vendor brand (Mi / HUAWEI / OPPO / Vivo / Honor),
   confirm the vendor channel is selected in TPNS diagnostics and the notification
   arrives with the app killed; otherwise confirm fallback to the TPNS channel.

## 7. Inputs required before implementation

- ✅ `tpns-configs.json` supplied (AccessID `1530005960`, client access key, SDK
  `1.4.4.12-release`); kept out of git. SecretKey stays backend-only.
- ✅ Package `com.campusly.app` confirmed in the TPNS console; region is Hong Kong
  (`app-hongkong-1`, international console) — regional SDK endpoints to verify.
- 🔶 Vendor channels: all five (Mi / HUAWEI / OPPO / Vivo / Honor) are designed in.
  To activate each one you must register `com.campusly.app` on that vendor's push
  platform, obtain its AppId / AppKey / AppSecret, enter them in the TPNS console
  (with **Action upon Click = Open app**, empty Channel ID), then re-download
  `tpns-configs.json`. Implementation of each channel waits on these credentials;
  until then the TPNS channel provides delivery.
- Still needed: confirmation whether a privacy/notification consent flow already
  exists in the app, and a workable native plugin source (existing maintained TPNS
  plugin or a wrapper built from Tencent's official AAR).

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| No maintained TPNS uni-app plugin | Fallback: build a thin wrapper around the official AAR (still Route A); if that proves unworkable, escalate Route B. |
| Console Quick Integration targets a Gradle `app/` module we don't have | Verify early how SDK 1.4.4.12-release loads `tpns-configs.json`; replicate via plugin assets / manifest meta-data before writing client code. |
| Cloud packaging rejects third-party SDK / dependency conflict | Validate early with a minimal custom base before writing client code. |
| Config file / client access key committed to git | Keep `tpns-configs.json` in an untracked path; inject at packaging time; `.gitignore` entry; no secrets in repo. |
| Account binding limits / stale bindings | Unbind on logout; verify limit in docs; UUID ids are short. |
| Vendor credentials / store approvals pending | Design all five now; implement each as credentials arrive; TPNS channel is the fallback until then. |
| Vendor SDK packaging in HBuilderX cloud packaging (permissions, `agconnect-services.json`) | Validate a minimal custom base with one vendor first; verify each vendor's config placement. |
| Regional endpoints for `app-hongkong-1` | Verify against current Tencent docs during implementation. |
| Cannot verify delivery in CI | Explicit manual device checklist as a release gate. |

## 9. Acceptance criteria

- Android app registers with TPNS and binds `account = CAMS User.id` on login.
- Logout/identity change unbinds the previous account.
- Backend can target a user via TPNS account without storing a device token (contract documented).
- All five vendor channel SDKs are wired in and configurable when credentials are
  available; TPNS channel delivery works independently of vendor activation.
- H5/Webpushr flows and all existing tests, type-check, and builds remain green.
- Build guide documents custom base + plugin packaging; secrets absent from git.
- Manual device checklist completed on a real Android device before release.
