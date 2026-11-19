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

## Packaging with the TPNS native plugin

The Android build declares the `cams-tpns` native plugin in
`src/manifest.json` (`app-plus.nativePlugins['cams-tpns']`). The plugin is only
present in App-Plus builds; the H5 bundle is never affected. The HBuilderX CLI
has two relevant packaging modes:

- **Release cloud package** — a normal installable APK/AAB for distribution. This
  is the checked-in `hbuilderx/android-pack.json` profile (`iscustom: false`) and
  is produced by `npm run package:android:cli`.
- **Custom debug base** (自定义基座) — a debug package that includes the native
  plugin so `uni.requireNativePlugin('cams-tpns')` works on a real device. This is
  selected with the CLI's `--iscustom true` flag; the Linux CLI does **not**
  require a second config file, so `hbuilderx/android-pack.json` stays the single
  release profile.

The commands below were derived from the installed CLI's own help output
(`cli --help` → `pack` / `launch app-android` / `base info` sections, verified
against `HBuilderX v5.34.2026102909`, `cli v1.0.0.0`). The relevant flags are:

| Flag | Meaning |
|------|---------|
| `--iscustom true` | Build a custom base instead of a release package |
| `--safemode true` | Use 安心打包 (safe cloud packaging) |
| `--android.packagename` | Android package name (required) |
| `--android.androidpacktype` | `0` own cert, `1` public cert, `2` DCloud legacy cert, `3` cloud cert |
| `--playground custom --customType local` | Run against the locally built custom base |

Start the CLI, log in, and import the project first (these steps are shared by
both modes):

```sh
npm run hbuilderx:start
cli user login --username '<dcloud-username>' --password '<dcloud-password>'
npm run hbuilderx:import
```

### Custom debug base (device testing of the native plugin)

Pass the custom-base parameters explicitly on the command line. Do not pass
`--config hbuilderx/android-pack.json` here: that file is the release profile and
sets `iscustom: false`.

```sh
cli pack \
  --project "$PWD" \
  --platform android \
  --iscustom true \
  --safemode false \
  --android.packagename com.campusly.app \
  --android.androidpacktype 3
```

To inspect the available standard/custom base for the project:

```sh
cli base info --project "$PWD" --platform android
```

After the custom base builds, install it and run the app against it on a
connected device (use `--native-log true` to see TPNS debug output):

```sh
cli launch app-android \
  --project "$PWD" \
  --playground custom \
  --customType local \
  --deviceId '<android-device-serial>' \
  --native-log true
```

The device must be connected and authorized via ADB; list serials with
`cli devices list`.

### Release package (plugin included)

Keep using the checked-in release profile; the declared native plugin is bundled
automatically:

```sh
npm run package:android:cli
# equivalent to:
# cli pack --config hbuilderx/android-pack.json --project "$PWD"
```

Edit `hbuilderx/android-pack.json` only to change the release package name or
select a certificate. Never put passwords, keystores, or TPNS SecretKeys in it.
The untracked TPNS client config (`hbuilderx/secrets/tpns-configs.json`) must be
present at packaging time; see [TPNS Android Push](./tpns-android-push.md).

> Verification note: the two `cli pack` commands above are documented from the
> installed CLI's help text, not from an executed cloud build. Running them
> requires a launched HBuilderX GUI, a DCloud login, and network access to the
> cloud build service, none of which are available in the headless CI/agent
> environment. `cli pack --help` itself refuses to run until `cli open` has
> launched HBuilderX, so the top-level `cli --help` output was used as the
> authoritative source for the flags. Task 5 performs and verifies the real
> custom-base build on a connected device.
