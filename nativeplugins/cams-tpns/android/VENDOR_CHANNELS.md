# Vendor channel artifacts — implementation checklist (NOT bundled)

> **STATUS: DESIGN-ONLY. NOTHING IN THIS DIRECTORY IS AN ACTIVE VENDOR CHANNEL.**
>
> This file is a checklist for the native developer, not a build input and not a
> real SDK artifact. No AAR, JAR, `.so`, AndroidManifest.xml, or vendor config
> file (e.g. `agconnect-services.json`) has been placed here, and none was
> fabricated. All five vendor channels (Mi, HUAWEI, OPPO, vivo, Honor) are
> **designed in but inactive**: activation requires vendor credentials that have
> not been supplied, plus a real HBuilderX custom-base build and on-brand device
> verification. The TPNS self-built channel is the delivery fallback.
>
> Authoritative, documentation-verified facts (dependency coordinates, manifest
> meta-data keys, services/receivers, runtime setters, ProGuard rules and console
> steps) live in `docs_to_read/guides/tpns-android-push.md` →
> "Vendor channels". That guide is the source of truth; this file only records
> what still has to be added to this `android/` plugin directory by a human.

## What a human must add here (per activated vendor)

- [ ] Real Tencent vendor-channel SDK artifacts for the activated vendor, at the
      exact coordinates from the guide (e.g. `com.tencent.tpns:xiaomi:1.4.4.12-release`).
      No binary blobs are committed in this repository.
- [ ] Any vendor-specific Gradle repositories/plugins (HUAWEI: Huawei Maven repo
      + `com.huawei.agconnect:agcp:1.9.1.301` + `apply plugin: 'com.huawei.agconnect'`).
- [ ] The vendor's permissions, components and meta-data merged into the app
      manifest (via the packaged AAR or an AndroidManifest). Keys recorded in the
      guide include `com.vivo.push.api_key` / `com.vivo.push.app_id` (vivo),
      `HONOR_APPID` (Honor), and the Mi/HUAWEI/OPPO services and receivers.
- [ ] HUAWEI only: the real `agconnect-services.json` at the app module root —
      supplied by the human and kept **untracked**. Do not create a placeholder.
- [ ] Vendor ProGuard `-keep` rules added to the app project's `proguard-rules.pro`.
- [ ] Runtime `XGPushConfig` setters (`setMiPushAppId`, `setMiPushAppKey`,
      `setOppoPushAppId`, `setOppoPushAppKey`, `enableOtherPush`) wired into
      `TpnsModule.init` before `registerPush`, sourced from untracked config.
- [ ] Compile against the real AARs and reconcile any `XGPushBaseReceiver`
      abstract methods the actual SDK declares.

## What is intentionally NOT here

- No `.aar` / `.jar` / `.so` binaries.
- No `agconnect-services.json`, `google-services.json`, or any vendor config file.
- No loose `AndroidManifest.xml` — DCloud's uni-app native-plugin format consumes
  AARs built in Android Studio, so manifest entries belong inside the built AAR
  or the app manifest, not as a fabricated file here.
- No vendor AppId/AppKey/AppSecret/MasterSecret/Client Secret — these stay in the
  console and in the untracked `hbuilderx/secrets/tpns-configs.json` where public
  client identifiers are allowed; secrets are server-side only.

## Gate

Nothing in this checklist is executed until the user supplies each vendor's
credentials. Console activation, config re-download, custom-base rebuild, and
on-brand device verification are all recorded as PENDING in the guide. Do not
claim any vendor channel is active or verified.
