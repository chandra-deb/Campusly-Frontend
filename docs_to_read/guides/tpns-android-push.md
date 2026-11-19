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
  `com.campusly.app` on each vendor's push platform, enter its credentials in the
  TPNS console, then re-download `tpns-configs.json` (see above). TPNS's own
  channel remains the delivery fallback until a vendor is activated.

Enabling a vendor channel is gated on that vendor's credentials being supplied;
until then the channel is designed in but not active. The exact credential field
names differ per vendor (Mi/vivo: AppId + AppKey + AppSecret; HUAWEI: AppId +
SecretKey; OPPO: AppKey + AppSecret + MasterSecret; Honor: AppId + ClientId +
SecretKey). The **Vendor channels** section below records the verified SDK
artifacts, manifest keys, config files, and per-vendor checklists. As of
2026-11-20 **no vendor credentials have been supplied and no channel is active**.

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

## Vendor channels — all five designed in, activation PENDING on credentials

All five vendor channels (Mi, HUAWEI, OPPO, vivo, Honor) are **designed in** but
**none is active**. No vendor AppId / AppKey / AppSecret has been supplied, so
every console-activation and on-brand-device verification step below is
**PENDING**. The TPNS self-built channel remains the delivery fallback until a
vendor is activated.

The facts below were read from Tencent's current TPNS vendor-channel integration
docs on 2026-11-20 and are *documentation-verified*, not build- or
device-verified: no vendor SDK artifact, Gradle build, or HBuilderX package was
available here, and no AAR/JAR/config file has been fabricated or committed.
Vendor dependency coordinates are pinned from the SDK upgrade guide
(`548/56364`); underlying vendor SDK versions come from the release notes
(`548/44520`).

| Vendor | Authoritative source (fetched 2026-11-20) |
|--------|--------------------------------------------|
| Mi / Xiaomi | <https://cloud.tencent.com/document/product/548/36654> |
| HUAWEI (HMS V5) | <https://cloud.tencent.com/document/product/548/45909> |
| OPPO | <https://cloud.tencent.com/document/product/548/36658> |
| vivo | <https://cloud.tencent.com/document/product/548/36657> |
| Honor | <https://cloud.tencent.com/document/product/548/74465> |
| Vendor index | <https://cloud.tencent.com/document/product/548/61135> |
| Registration error codes | <https://cloud.tencent.com/document/product/548/45659> |
| Coordinates / raw vendor SDK versions | <https://cloud.tencent.com/document/product/548/56364>, <https://cloud.tencent.com/document/product/548/44520> |

Raw vendor SDK versions recorded in the release notes (each tied to the TPNS
release that upgraded it, not necessarily restated in 1.4.4.12): Xiaomi 7.12.4
(TPNS 1.4.4.10), HUAWEI HMS Push 6.12.0.300, OPPO 3.5.1 (TPNS 1.4.3.9), vivo
4.0.6.0 (TPNS 1.4.4.4), Honor 7.0.61.303 (TPNS 1.4.3.7). Integration uses the
TPNS wrapper coordinates below, not these raw versions directly.

### Mi (Xiaomi) — PENDING

- **Vendor console:** 小米开放平台 → 推送运营平台
  (`dev.mi.com/console/appservice/push.html` → `admin.xmpush.xiaomi.com`). Enable
  push for `com.campusly.app`; obtain **AppId, AppKey, AppSecret**.
- **TPNS console:** 配置管理 → 基础配置 → 小米官方推送通道 (AppId / AppKey /
  AppSecret).
- **Dependency:** `com.tencent.tpns:xiaomi:1.4.4.12-release`.
- **Manifest (manual/Eclipse integration):** custom signature permission
  `<pkg>.permission.MIPUSH_RECEIVE` + its `<uses-permission>`; activity
  `com.xiaomi.mipush.sdk.NotificationClickedActivity` with meta-data
  `supportStyle=scene|voip`; meta-data `supportGetAndroidID=false`; services
  `com.xiaomi.push.service.XMPushService`, `com.xiaomi.push.service.XMJobService`,
  `com.xiaomi.mipush.sdk.PushMessageHandler`,
  `com.xiaomi.mipush.sdk.MessageHandleService`; receivers
  `com.xiaomi.push.service.receivers.NetworkStatusReceiver`,
  `com.xiaomi.push.service.receivers.PingReceiver`, and the TPNS bridge
  `com.tencent.android.mipush.XMPushMessageReceiver` (actions
  `com.xiaomi.mipush.RECEIVE_MESSAGE`, `MESSAGE_ARRIVED`, `ERROR`).
- **Runtime before `registerPush`:** `XGPushConfig.setMiPushAppId(ctx, "APPID")`,
  `XGPushConfig.setMiPushAppKey(ctx, "APPKEY")`,
  `XGPushConfig.enableOtherPush(ctx, true)`.
- **ProGuard:** `-keep class com.xiaomi.**{*;}` and
  `-keep public class * extends com.xiaomi.mipush.sdk.PushMessageReceiver`.
- **Notes:** avoid the words "test"/"测试" in test payload text (Mi may filter it
  into 非重要消息). Registration failures: filter debug logs on `OtherPush`, then
  look up the code in `548/45659`.

### HUAWEI (HMS V5) — PENDING

- **Vendor console:** 华为开放平台
  (`developer.huawei.com/consumer/cn/console/overview`). Create the app with
  package `com.campusly.app` (must match the TPNS console), register its **SHA256
  certificate fingerprint**, enable 推送服务 (全部服务 → 推送服务 → 立即开通). Obtain
  **APPID + Client Secret** and download the config file
  **`agconnect-services.json`** (我的项目 → 项目设置).
- **TPNS console:** App 推送管理 → 基础配置 → 华为官方推送通道 (AppId = 华为 APPID,
  SecretKey = Client Secret).
- **Config file:** the real `agconnect-services.json` must be placed at the app
  module root (not a submodule) at packaging time. **Not present here** — the
  human partner must supply it and keep it untracked. No such file was fabricated.
- **Repos / plugin:** Huawei Maven `https://developer.huawei.com/repo/`, classpath
  `com.huawei.agconnect:agcp:1.9.1.301`, `apply plugin: 'com.huawei.agconnect'`.
- **Dependencies:** `com.tencent.tpns:huawei:1.4.4.12-release`,
  `com.huawei.hms:push:6.12.0.300`.
- **Manifest (manual):** service `com.huawei.android.hms.tpns.HWHmsMessageService`
  with action `com.huawei.push.action.MESSAGING_EVENT`.
- **Runtime before `registerPush`:** `XGPushConfig.enableOtherPush(ctx, true)`
  (AppId/Secret come from `agconnect-services.json`).
- **ProGuard:** keep `com.hianalytics.android.**`, `com.huawei.updatesdk.**`,
  `com.huawei.hms.**`, `com.huawei.agconnect.**`; add the documented AndResGuard
  whitelist if that plugin is used.
- **Notes:** vendor-channel registration only works with a **signed release
  package**; no arrival callback (click callback only); Huawei message
  classification applies (资讯营销 capped, 服务与通讯 unrestricted — apply for
  self-classification if needed).

### OPPO — PENDING

- **Vendor console:** OPPO 开发平台 (`open.oppomobile.com`, enterprise account) →
  管理中心 → 服务分发 → 推送服务 — apply for push permission (requires the app to
  be listed in the OPPO store and not be in the loan category). Obtain **AppKey,
  AppSecret, MasterSecret** from `push.oppo.com` → 配置管理 → 应用配置.
- **TPNS console:** 配置管理 → 基础配置 → OPPO 官方推送通道 (AppKey / AppSecret /
  MasterSecret).
- **Default channel:** create channel ID `default_message`, name `默认通知`, in the
  OPPO console for Android 8+ compatibility.
- **Dependencies:** `com.tencent.tpns:oppo:1.4.4.12-release`,
  `com.google.code.gson:gson:2.6.2`, `commons-codec:commons-codec:1.15` (the latter
  two required since TPNS SDK 1.3.2.0).
- **Manifest (manual):** permissions `com.coloros.mcs.permission.RECIEVE_MCS_MESSAGE`
  and `com.heytap.mcs.permission.RECIEVE_MCS_MESSAGE`; services
  `com.heytap.msp.push.service.CompatibleDataMessageCallbackService` (permission
  `com.coloros.mcs.permission.SEND_MCS_MESSAGE`, action
  `com.coloros.mcs.action.RECEIVE_MCS_MESSAGE`) and
  `com.heytap.msp.push.service.DataMessageCallbackService`.
- **Runtime before `registerPush`:** `XGPushConfig.setOppoPushAppId(ctx, "<Oppo
  AppKey>")`, `XGPushConfig.setOppoPushAppKey(ctx, "<Oppo AppSecret>")`,
  `XGPushConfig.enableOtherPush(ctx, true)`. Note the counterintuitive mapping:
  the "AppId" setter takes the **AppKey** value and the "AppKey" setter takes the
  **AppSecret** value.
- **ProGuard:** `-keep class com.heytap.mcssdk.**{*;}` and
  `-keep class com.heytap.msp.push.**{*;}`.
- **Notes:** no in-app messages (those fall back to the TPNS self-built channel);
  daily quota applies; requires ColorOS V3.1+; register failure `code=30` means
  the app is still in OPPO review.

### vivo — PENDING

- **Vendor console:** vivo 开放平台 (`dev.vivo.com.cn`) — apply for push permission
  and obtain **AppID, AppKey, AppSecret**; the app must be approved/listed on the
  vivo platform.
- **TPNS console:** 配置管理 → 基础配置 → vivo 官方推送通道 (AppId / AppKey /
  AppSecret).
- **Gradle placeholders:** `VIVO_APPID`, `VIVO_APPKEY`.
- **Dependency:** `com.tencent.tpns:vivo:1.4.4.12-release`.
- **Manifest (manual):** service `com.vivo.push.sdk.service.CommandClientService`
  (permission `com.push.permission.UPSTAGESERVICE`), activity
  `com.vivo.push.sdk.LinkProxyClientActivity`, receiver
  `com.tencent.android.vivopush.VivoPushMessageReceiver` (action
  `com.vivo.pushclient.action.RECEIVE`), meta-data
  `com.vivo.push.api_key=${VIVO_APPKEY}`, `com.vivo.push.app_id=${VIVO_APPID}`,
  `sdk_version_vivo=483` and the vendor-supplied `local_iv` value.
- **Runtime before `registerPush`:** `XGPushConfig.enableOtherPush(ctx, true)`.
- **ProGuard:** keep `com.vivo.push.**`, `com.vivo.vms.**`, and
  `com.tencent.android.vivopush.VivoPushMessageReceiver`.
- **Notes:** no in-app messages; daily quota (2/5 operational messages per user
  per day); push window 07:00–23:00; a debug build may need the "后台弹出界面"
  permission to open the app on tap; error `10045` means still in vivo review.

### Honor — PENDING

- **Vendor console:** 荣耀开发者服务平台 (`developer.hihonor.com`, enterprise
  account) — create the app, apply for push service (package name + certificate
  fingerprint). Obtain **AppId, Client ID, Client Secret**.
- **TPNS console:** App 推送管理 → 基础配置 → 荣耀官方推送通道 (AppId / ClientId /
  SecretKey).
- **Gradle placeholder:** `HONOR_APPID`.
- **Dependency:** `com.tencent.tpns:honor:1.4.4.12-release` (supported since TPNS
  SDK 1.3.3.0; Magic UI 4.0+ since 1.3.8.0).
- **Manifest (manual):** permission
  `com.hihonor.push.permission.READ_PUSH_NOTIFICATION_INFO`; service
  `com.tencent.android.tpush.honor.HonorMessageService` with action
  `com.hihonor.push.action.MESSAGING_EVENT`; meta-data
  `com.hihonor.push.sdk_version=7.0.41.301` (doc value — verify against the
  pinned SDK) and `com.hihonor.push.app_id=${HONOR_APPID}`.
- **Runtime before `registerPush`:** `XGPushConfig.enableOtherPush(ctx, true)`.
- **ProGuard:** keep `com.hihonor.push.framework.aidl.**` and
  `com.hihonor.push.sdk.**`.
- **Notes:** requires a signed package; Honor separated from Huawei in 2024, so
  Honor devices need this channel for offline push (Huawei channel no longer
  reaches them).

### Manual console-activation checklist (per vendor, once credentials arrive)

For each of **Mi, HUAWEI, OPPO, vivo, Honor** — **all five currently PENDING**:

1. Register `com.campusly.app` on that vendor's push platform (enterprise account
   where required) and satisfy any review / store-listing prerequisite.
2. Enter the exact credential set in the matching TPNS console panel: Mi and vivo
   → AppId / AppKey / AppSecret; HUAWEI → AppId / SecretKey (+ SHA256 fingerprint,
   + `agconnect-services.json`); OPPO → AppKey / AppSecret / MasterSecret (+
   `default_message` channel); Honor → AppId / ClientId / SecretKey (+ fingerprint).
3. Set **Action upon Click = Open app** and leave **Channel ID empty**; save.
4. Re-download `tpns-configs.json` into `hbuilderx/secrets/` (untracked) and confirm
   with `git status` that it is still untracked. Rebuild the custom base.
5. Record which channel was activated and when in the console; keep every vendor
   secret out of this repository (only the public client identifiers belong in the
   untracked config).

### Manual native-integration checklist (per activated vendor — Step 2)

1. Add the real vendor SDK AAR/JAR/`.so` artifacts to the plugin `android/` dir
   (coordinates listed above). **None are bundled here** — no artifact was
   fabricated.
2. Add the dependency coordinates and any required Maven repositories / plugins
   (HUAWEI needs the Huawei repo and the `agconnect` Gradle plugin).
3. Merge that vendor's manifest permissions, components and meta-data above into
   the app manifest (via the packaged AAR or an AndroidManifest).
4. For HUAWEI, place the real `agconnect-services.json` at the app module root,
   untracked.
5. Add the vendor ProGuard rules to the app project's `proguard-rules.pro`.
6. Wire the vendor runtime setters and `XGPushConfig.enableOtherPush(ctx, true)`
   into `TpnsModule.init` before `registerPush`, using credentials from the
   untracked config (never hardcoded).
7. Compile against the real AARs and adjust any `XGPushBaseReceiver` abstract
   methods the actual SDK requires.

### On-brand device verification checklist (per activated vendor — Step 4)

For each activated vendor, on a device of that brand: build/install the custom
base (see [Android build](./android-build.md)), kill the app, send by TPNS account
from the backend, and confirm:

- TPNS diagnostics show the vendor token bind (`other push type: xiaomi|huawei|
  oppo|vivo|honor`, successful `bind OtherPushToken`) rather than the TPNS
  self-built channel.
- The notification arrives with the app killed (subject to that vendor's battery
  policies and the vendor-specific notes above).
- Tapping opens the app and routes per the payload contract.
- **Fallback check:** with a vendor *not* activated, delivery uses the TPNS
  self-built channel and the app still starts normally.

All of the above are **PENDING**: this environment has no vendor credentials, no
SDK artifacts, no HBuilderX GUI/login, and no connected brand devices. No channel
is claimed active or verified.

## Related documents

- [Android build](./android-build.md) — custom debug base and release packaging
  commands, and how the plugin is declared in `src/manifest.json`.
