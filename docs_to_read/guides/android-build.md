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