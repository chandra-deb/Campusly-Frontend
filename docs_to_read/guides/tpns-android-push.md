# TPNS Android Push

Campusly Android (App-Plus) push uses [Tencent TPNS](https://cloud.tencent.com/product/tpns)
 through the `cams-tpns` native plugin. H5 push is unchanged and still uses
 Webpushr. This page records the console setup, the client/payload contract, and
 the backend send-by-account contract. Backend implementation is out of scope for
 this repository.

## TPNS application

| Setting | Value |
|---------|-------|
| Application | `Campusly Native-Android` |
| Android package | `com.campusly.app` |
| AccessID | `1530005960` |
| Region / console | `app-hongkong-1` (international console) |
| SDK version | `1.4.4.12-release` (pinned in `nativeplugins/cams-tpns/package.json`) |

## Client config — untracked, re-download on change

The TPNS client config is `hbuilderx/secrets/tpns-configs.json`. This path is
gitignored and must **never** be committed. It contains only the public client
identifiers `access_id` and `access_key`. The **SecretKey is server-side only**
and must never enter this repo; it is held by the backend team and used only for
the REST send API.

**Re-download rule:** re-download `tpns-configs.json` from the TPNS console into
`hbuilderx/secrets/` after **any** vendor-channel change (enabling a channel, or
changing its AppId/AppKey/AppSecret). The freshly downloaded file carries the
vendor channel config and replaces the old copy; rebuild the custom base after
replacing it. Confirm with `git status` that the file is still untracked.

Do not paste the config contents into tracked files, `src/manifest.json`, or
any environment file. **Important correction:** the TPNS Android SDK does *not*
read a `tpns-configs.json` from its assets. That filename belongs to the
WeChat mini-app (多端应用) devtools, which references it from
`project.miniapp.json` → 扩展 SDK. See "SDK integration surface" below for how
the Android SDK actually receives its credentials and regional endpoint. The
`hbuilderx/secrets/tpns-configs.json` path remains the untracked, user-supplied
input for this project; how it is translated into Android manifest values by
the HBuilderX packaging step is **not verified** here and is a manual
packaging step.

## Console settings

For the TPNS application — and for each of the five vendor channels — set:

- **Action upon Click = "Open app"**. Tap routing is then handled entirely in
  the app by the payload contract below.
- **Channel ID = empty** (leave the field blank).
- Enable all five vendor channels: **Mi, HUAWEI, OPPO, Vivo, Honor**. Register
  `com.campusly.app` on each vendor's push platform, enter its AppId / AppKey /
  AppSecret in the TPNS console, then re-download `tpns-configs.json` (see above).
  TPNS's own channel remains the delivery fallback until a vendor is activated.

Enabling a vendor channel is gated on that vendor's credentials being supplied;
until then the channel is designed in but not active.

## Tap payload contract

The native bridge normalizes a notification event into:

```ts
type TpnsMessage = {
  kind: 'click' | 'receive';
  payload: TpnsPayload | null;
};
```

with the payload shape:

```ts
type TpnsPayload = {
  type: 'activity' | 'attendance' | 'general';
  id?: number | string;   // activity/session id when applicable
  url?: string;           // reserved; validated against internal routes only
};
```

Routing rules (implemented in `src/app/core/services/tpns-navigation.ts`):

- Only `kind: 'click'` navigates; `receive` never does.
- `activity` + `id` → student activity detail.
- `attendance` → attendance confirmation.
- Anything else (including a missing payload) → app home.
- `url` is **never** used as a navigation target, so a malformed or external URL
  can never navigate off-app.

## Backend send-by-account contract (documented, not implemented here)

The CAMS backend targets a user by TPNS **account**; no raw device token is
persisted. The account is the string form of the CAMS user id,
`String(User.id)` (a UUID). The client binds that account on login/profile
resolution and unbinds it on logout/account switch.

Send through the TPNS **server-side REST API** with the AccessID/SecretKey (AK/SK)
held **server-side only**:

```json
{
  "audience_type": "account",
  "account_list": ["<String(User.id)>"],
  "platform": "android",
  "message": {
    "title": "Notification title",
    "content": "Notification body",
    "payload": {
      "type": "activity",
      "id": 42
    }
  }
}
```

- `audience_type: "account"` — address by bound TPNS account, not by token.
- `account_list: [String(User.id)]` — one or more CAMS user UUIDs as strings.
- `platform: "android"`.
- `message.payload` must match `TpnsPayload` above so a tap routes correctly.
- Use `content-available`/silent fields only if required by Tencent's current
  server API; endpoint path, API version, and request signing follow Tencent's
  current server-side documentation for the `app-hongkong-1` region.
- Never place the SecretKey in this repository, the client config, the Android
  package, or a client environment variable.

This is the TPNS equivalent of Webpushr's `cams_user_id` attribute targeting and
keeps device tokens out of the CAMS backend.

## Troubleshooting

- **Token missing / registration never succeeds** — confirm the custom debug
  base (not the standard base) is installed; the plugin is absent on a standard
  base and `initTpns()` becomes a no-op. Check `hbuilderx/secrets/tpns-configs.json`
  is present at packaging time with correct `access_id`/`access_key`, the package
  is `com.campusly.app`, and the regional endpoint is `app-hongkong-1`. Run the
  app with `--native-log true` and check the TPNS diagnostics for a registration
  error. Client init retries are bounded (3 attempts), so a failed startup needs
  an app restart.
- **Account not bound / pushes not reaching a specific user** — verify the user
  is signed in when binding runs and that debug logs show `bindAccount` succeeding
  with the exact `String(User.id)` used by the backend. A bind requested before
  registration completes is deferred and applied after a successful init. Logout
  unbinds; on a shared device sign the intended user back in. Confirm the backend
  uses `audience_type: "account"` and the same UUID in `account_list`.
- **Vendor channel inactive / poor arrival with the app killed** — confirm the
  vendor is enabled in the console with **Action upon Click = Open app** and empty
  **Channel ID**, that the vendor credentials were entered, and that
  `tpns-configs.json` was re-downloaded and the custom base rebuilt afterwards.
  On-brand devices can be checked in TPNS diagnostics for the selected channel;
  if a vendor is not activated, delivery falls back to the TPNS channel, which is
  expected. Vendor battery/optimization policies on the device also affect
  killed-state delivery.

## SDK integration surface — verified against current Tencent docs (2026-11-20)

All facts in this section were read from Tencent/DCloud documentation fetched
on 2026-11-20. No SDK binary or Gradle build was present in the verification
environment, so these are *documentation-verified*, not build-verified.

| Topic | Authoritative source |
|-------|----------------------|
| SDK version / release date | <https://cloud.tencent.com/document/product/548/44520> — `1.4.4.12` released 2026-09-23 and is the latest Android SDK |
| Integration / permissions / config | <https://cloud.tencent.com/document/product/548/36652> |
| Exact dependency coordinates | <https://cloud.tencent.com/document/product/548/56364> |
| Client API signatures | <https://cloud.tencent.com/document/product/548/36659> |
| Privacy / consent gating | <https://cloud.tencent.com/document/product/548/57361> |
| `tpns-configs.json` provenance | <https://developers.weixin.qq.com/miniprogram/dev/platform-capabilities/miniapp/handbook/devtools/tpns.html> |
| uni-app native plugin structure / `mUniSDKInstance.getContext()` / `invokeAndKeepAlive` | <https://nativesupport.dcloud.net.cn/NativePlugin/course/android> |

### Exact dependency coordinates (SDK `1.4.4.12-release`)

From the Android SDK upgrade guide:

```groovy
implementation "com.tencent.tpns:tpns:1.4.4.12-release"     // main package
implementation "com.tencent.tpns:xiaomi:1.4.4.12-release"   // Mi
implementation "com.tencent.tpns:huawei:1.4.4.12-release"   // HUAWEI
implementation "com.tencent.tpns:oppo:1.4.4.12-release"     // OPPO
implementation "com.tencent.tpns:vivo:1.4.4.12-release"     // vivo
implementation "com.tencent.tpns:honor:1.4.4.12-release"    // Honor
implementation 'com.huawei.hms:push:6.12.0.300'             // HMS Core Push module
implementation 'com.google.code.gson:gson:2.6.2'            // required since 1.3.2.0 for OPPO
implementation 'commons-codec:commons-codec:1.15'           // required since 1.3.2.0 for OPPO
```

`com.tencent.tpns:meizu:1.4.4.12-release` also exists but is **not** used: the
spec enables only Mi, HUAWEI, OPPO, vivo and Honor. These are coordinates, not
files: no AAR/JAR has been fabricated or committed in this repository.

### How config is loaded (not a `tpns-configs.json`)

Tencent's Android SDK reads credentials at build time from Gradle
`manifestPlaceholders` (`XG_ACCESS_ID`, `XG_ACCESS_KEY`) or, for manual
integration, from `<meta-data>` in `AndroidManifest.xml`:

- `XG_V2_ACCESS_ID` — AccessID (documented as a 10-digit number starting with `15`)
- `XG_V2_ACCESS_KEY` — AccessKey (documented as a 12-character string starting with `A`)
- Runtime overrides exist: `XGPushConfig.setAccessId(Context, long)` and
  `XGPushConfig.setAccessKey(Context, String)`.
- Regional endpoint: `<meta-data android:name="XG_SERVER_SUFFIX" android:value="…"/>`.
  Tencent lists `tpns.hk.tencent.com` for 中国香港 (Hong Kong), which corresponds
  to this app's `app-hongkong-1` console region (confirm the id↔domain mapping in
  the console). Without it, registration fails with `-502` / `1008003`.

For comparison, DCloud's own TPNS plugin (`TX-TPNS`, plugin id 3899) exposes the
same values as packaging parameters named `XG_V2_ACCESS_ID_Android`,
`XG_V2_ACCESS_KEY_Android` and `XG_SERVER_SUFFIX_Android` (and a separate
`assets/google-services.json` for FCM). Our plugin does not use that plugin.

`tpns-configs.json` is instead a config file of the **WeChat mini-app
developer tools**: the WeChat guide says to enable push in
`project.miniapp.json` → 扩展 SDK and supply `tpns-configs.json` there. It is
not an input to the TPNS Android SDK and not a DCloud uni-app plugin file. The
user-supplied file at `hbuilderx/secrets/tpns-configs.json` must therefore be
translated into the manifest values above by the human at packaging time; that
translation is **PENDING** and must not be invented.

### Required permissions and components (from the SDK integration doc)

- Custom permission `<app-package>.permission.XGPUSH_RECEIVE` (`signature`) plus
  its `<uses-permission>`.
- Required: `INTERNET`, `ACCESS_WIFI_STATE`, `ACCESS_NETWORK_STATE`,
  `SCHEDULE_EXACT_ALARM`, `POST_NOTIFICATIONS` (the last two requested by the
  app before calling push business APIs).
- Common: `WAKE_LOCK`, `VIBRATE`, `RECEIVE_USER_PRESENT`, `GET_TASKS`,
  `WRITE_EXTERNAL_STORAGE`.
- Components: `TpnsActivity`, `InnerTpnsActivity`, `XGPushReceiver` (actions
  `com.tencent.android.xg.vip.action.SDK`, `INTERNAL_PUSH_MESSAGE`,
  `ACTION_SDK_KEEPALIVE`), `XGVipPushService`, `XGRemoteService`,
  `XGPushProvider`, `SettingsContentProvider`, `MqttService`,
  `com.tencent.tpns.baseapi.base.SettingsContentProvider`, plus the app's own
  `XGPushBaseReceiver` subclass with actions
  `com.tencent.android.xg.vip.action.PUSH_MESSAGE` and `FEEDBACK`.
- ProGuard must keep `com.tencent.android.tpush.**`, `com.tencent.tpns.**` and
  all `UniModule` subclasses.

### Client APIs used by the bridge (from the API reference)

All classes are under package prefix `com.tencent.android.tpush`:

- Init/register: `XGPushManager.registerPush(Context, XGIOperateCallback)`;
  `XGIOperateCallback.onSuccess(Object data, int flag)` / `onFail(Object data,
  int errCode, String msg)`. `data` is the device token on success.
- Debug: `XGPushConfig.enableDebug(Context, boolean)` (must be false in release).
- Token: `XGPushConfig.getToken(Context)` (returns `null`/`0` before registration).
- Bind account: `XGPushManager.upsertAccounts(Context, List<AccountInfo>,
  XGIOperateCallback)` with `new XGPushManager.AccountInfo(
  XGPushManager.AccountType.UNKNOWN.getValue(), String(User.id))`. The DCloud
  TPNS plugin uses account type `0` (UNKNOWN) for a generic account, matching
  this usage. Confirm the account type is permitted in the TPNS console.
- Unbind: `XGPushManager.delAccount(Context, String, XGIOperateCallback)`.
- Messages: override `XGPushBaseReceiver.onTextMessage` (透传 / receive) and
  `onNotificationClickedResult` (click). Notification click custom content is
  read in the target Activity via
  `XGPushManager.getCustomContentFromIntent(Context, Intent)`, not in the
  receiver; wiring that call from the App-Plus launch Activity is a manual step.

### Privacy / consent prerequisite

Tencent's compliance guide is explicit: the SDK and any business API must not
be initialised before the end user has validly agreed to the privacy policy; it
recommends `XGPushConfig.setAutoInit(false)` in `Application.attachBaseContext()`
if auto-init is not wanted, and gating `registerPush` on consent. Campusly has
**no privacy/notification-consent flow** in `src/` (the only notification
opt-in found is an SMS checkbox on the registration page). Per the task ruling,
no new consent UI was added: gating `initTpns()` on a real consent decision is a
**prerequisite** that must be implemented by the human before release. The
bridge currently initialises on `App.vue` `onLaunch` without such a gate.

Also note: Tencent's docs contain a notice titled "【重要】移动推送 TPNS 产品停止售卖公告"
(next link from the SDK upgrade guide). Confirm that the existing
`app-hongkong-1` application can continue to use SDK `1.4.4.12-release` before
committing to this integration.

## Related documents

- [Android build](./android-build.md) — custom debug base and release packaging
  commands, and how the plugin is declared in `src/manifest.json`.
