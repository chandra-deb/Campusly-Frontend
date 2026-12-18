# Android build

This project uses uni-app's App-Plus target and the Linux HBuilderX CLI for
Android packaging. It does not use Capacitor or a standalone Gradle project.

## Prerequisites

- Node.js and npm installed
- Dependencies installed with `npm install`
- HBuilderX installed when you need an emulator/device preview or a signed
  APK/AAB
- An Android SDK/device configured in HBuilderX for local device testing

## Install the Linux CLI

Download the Linux x64 package from the [DCloud Linux CLI page](https://hx.dcloud.net.cn/Tutorial/install/linux-cli),
extract it, and add its directory to `PATH`:

```sh
export PATH="$HOME/HBuilderX:$PATH"
cli --version
```

Persist the `PATH` line in `~/.bashrc` or the shell startup file used by CI.
The current DCloud Linux CLI has been tested by DCloud on Ubuntu 20.04; other
Linux distributions may require additional system libraries.

The AppID in `src/manifest.json` is the project AppID used by this build. Replace
it through HBuilderX before publishing if DCloud assigns a different AppID.

## Build the App-Plus bundle

```sh
npm run build:android
```

This is an alias for `npm run build:app-plus`. With the current uni-app CLI,
the generated App-Plus bundle is written to `dist/build/app/`.

For iterative development, use:

```sh
npm run dev:app-plus
```

## Run on Android

1. Open this repository in HBuilderX.
2. Select **Run > Run to device/emulator > Run to Android App**.
3. Choose a connected Android device or configured emulator.

## Create an installable package

Start the CLI, log in, import the project, and package it with the checked-in
profile:

```sh
npm run hbuilderx:start
cli user login --username '<dcloud-username>' --password '<dcloud-password>'
npm run hbuilderx:import
npm run package:android:cli
```

The CLI profile uses DCloud's public certificate mode and writes the package
result or download link to the command output. Edit
`hbuilderx/android-pack.json` before release to change the Android package
name or select a custom certificate. Never put passwords or keystores in that
file.

The same project can still be opened in HBuilderX's visual editor for device
preview and manual **Build > Native App** packaging.

Do not commit keystores, passwords, or generated `dist/` output.

## FCM push plugin (`cams-fcm`)

Android app-plus builds include the `cams-fcm` UTS plugin under
`src/uni_modules/cams-fcm/**` and the Firebase client config at
`src/nativeResources/android/google-services.json`
(Firebase project `campusly-bc142`, Android package `com.campusly.app`).

- The plugin is wired only inside `#ifdef APP-PLUS` in `src/main.ts`,
  `src/App.vue` and `src/env.d.ts`; H5 keeps using Webpushr unchanged.
- `utssdk/app-android/config.json` pins `firebase-messaging:24.1.2`,
  `core-ktx:1.13.1` and the `google-services:4.4.3` Gradle plugin for
  compatibility with the app's `minSdkVersion 21` and HBuilderX toolchain.
- First-launch notification consent is shown in-app before login; Android 13+
  `POST_NOTIFICATIONS` is requested and FCM initialized only after login and
  opt-in. The Me page toggle changes the choice later.
- Build/package the Android app with HBuilderX or `npm run build:app-plus` /
  `npm run package:android:cli` on a machine with the matching UTS native
  compiler toolchain. If `npm run build:app-plus` reports a missing/incompatible
  `@dcloudio/uts-*` native compiler package, install the DCloud toolchain for
  the pinned `@dcloudio/uni-uts-v1` version or use HBuilderX directly; this is a
  local build-environment requirement, not a web/H5 dependency.
- Real-device checklist (not verified in this repo's automated tests):
  1. Install a fresh APK on an Android device with Google Play services.
  2. First launch shows the notification consent dialog before login (no OS
     permission prompt yet).
  3. After login + Allow, Android 13+ shows `POST_NOTIFICATIONS`; backend logs
     show `POST /api/notifications/devices`.
  4. Trigger a waitlist promotion/reminder/publish from a synthetic account and
     confirm one notification displays and tapping opens the activity detail
     route (including cold start after killing the app).
  5. Logout unregisters the device and deletes the native FCM token.
  6. Mainland-China Google-services reachability is a known owner-accepted
     delivery limitation; no workaround is included.