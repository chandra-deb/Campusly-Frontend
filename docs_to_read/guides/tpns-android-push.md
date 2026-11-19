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

At packaging time the config is copied into the plugin where the SDK expects it
(see the Android build guide and the native bridge task). Do not paste its
contents into tracked files, `src/manifest.json`, or any environment file.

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

## Related documents

- [Android build](./android-build.md) — custom debug base and release packaging
  commands, and how the plugin is declared in `src/manifest.json`.
- TPNS SDK artifact names, exact config loading mechanism, permissions, and
  regional endpoints for SDK `1.4.4.12-release` are verified and recorded during
  the native bridge implementation task.
