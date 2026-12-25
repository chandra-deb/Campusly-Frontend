# AGENTS.md

## Git push

SSH auth via `~/.ssh/id_ed25519` is working. Use standard SSH-based git commands:

```sh
git push origin <branch>
```

Do not change the `origin` remote or switch its protocol.

## Commits: contextual, file by file

- **Stage and commit contextually, file by file.** Review each changed file and group related files that belong to the same logical change (implementation + its tests/docs/config) into one coherent commit. Keep unrelated changes in separate commits.
- **Never blanket-stage** with `git add .` or `git add -A` when unrelated changes exist. Before committing, inspect `git status` and `git diff --cached --stat` to confirm only the intended files are staged, and keep each commit message scoped to that change.

## UI changes: before/after screenshots in every PR

This applies to **every** UI-affecting task/PR (pages, components, layouts, styles, interactions, assistant/messaging UI, etc.), not only large features.

- **Before and after screenshots are mandatory in the PR.** Capture the old UI before the change and the new UI after it, and attach both visibly in the PR description (comparison image or before/after table) so the requester can see the difference without running the app.
- **Use Chrome headless for captures.** Drive the H5 app with headless Chrome (e.g. Puppeteer/Playwright with `/usr/bin/google-chrome`), primarily at a 430×932 mobile viewport plus a 360×800 narrow-width check when layout changes. Verify no horizontal overflow.
- **Use mock/synthetic data by default.** Prefer mock mode (`CHAT_DATA_SOURCE=mock` / seeded fixtures) for UI work. If the task needs the live integration flow, use the seeded local demo stack with synthetic accounts only; never use real user data or production content in screenshots.
- **Attach screenshots to the PR — never commit them to the repo.** Use `gh pr edit <number> --attach './shot.webp#Alt text'` (or `gh pr create --attach ...`), or drag/drop into the PR description/comments. GitHub stores these as user attachments outside git. Keep image files compressed locally (WebP/PNG) and do not add screenshots under `docs/screenshots/` for PR evidence unless the requester explicitly asks for repo documentation screenshots.
- **For UI reviews, capture and share screenshots during the review** (not just findings in prose) so the requester can see the screens too.
- **Always verify before requesting review** and report the results in the PR: `npm run type-check`, `npm test`, and `npm run test:push` (H5 build + push tests). Exercise the changed UI flow in headless Chrome and note the formats/states covered.

## Cross-platform development (H5 + Android `app-plus`)

This repository ships both the H5 web app (`npm run build:h5`) and the Android APK (`npm run build:android` + HBuilderX cloud build) from a single `development` integration branch (`main` remains the production deployment branch). Keep ~98% of code shared and isolate platform differences to thin adapters:

- **Single trunk, no platform branches:** Land features and fixes on `development` for both H5 and Android together.
- **No business logic in `#ifdef` or native code:** Keep API calls, state, validation, and routing in shared `.ts`/`.vue` files. Only wrap raw OS/browser APIs (`window.open`, file download, camera capture, push, `window.location.origin`) behind thin adapters in `src/app/core/` or `src/uni_modules/`.
- **Safe-area insets on every page:** Use `var(--app-safe-top, env(safe-area-inset-top, 0px))` (or `<AuthShell>` / `social-writing.scss`) for top headers and `var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))` for fixed bottom bars. `--app-safe-top`/`--app-safe-bottom` are defined once in `src/App.vue`.
- **Pull-to-refresh config:** Any page that calls `onPullDownRefresh()` must declare `"enablePullDownRefresh": true` in `src/pages.json`.
- **Android V8 runtime safety:** Prefer `uni.*` APIs over browser-only globals (`window`, `document`, `new URL`, `TextEncoder`, `atob`, `navigator.clipboard`). Avoid unpolyfilled ES2021+ methods unless covered by `src/app/core/utils/runtime-compat.polyfill.ts` and `src/app/core/utils/url-search-params.polyfill.ts`. For public web links (QR URLs, share links), fall back to `API_CONFIG.PUBLIC_WEB_BASE_URL` when `window.location.origin` is not HTTP(S).
- **Browser-global guardrail:** `src/app/resources/cross-platform-guardrails.test.mjs` fails when shared code (outside `src/app/core/` and `src/uni_modules/`) uses `window.*`, `document.*`, `navigator.*`, `new URL`, `TextEncoder`, `atob`, Web Storage or `replaceAll`, reads `window.location.origin`, adds an unsafe fixed bottom bar, or adds `#ifdef` outside adapters/bootstrap. Use `getPublicWebOrigin()` (`public-web-origin.service.ts`) for share/QR origins and `openExternalUrl()` (`external-link.service.ts`) for external links; extend an adapter instead of growing the test's `GUARDED_BROWSER_USAGE` allowlist.
- **QR scanner adapter:** Keep QR decoding and confirmation flows routed through `src/app/core/services/native-scanner.service.ts` (Android Camera2 UTS plugin `src/uni_modules/cams-qr-scanner` with `uni.scanCode` fallback; H5 uses `html5-qrcode`).
- **Verification before merge/release:**
  - Always run `npm run type-check && npm test && npm run test:push` (`src/app/resources/android-compat.test.mjs` enforces Android manifest, safe-area, pull-refresh, and UTS scanner invariants automatically).
  - Run `npm run build:android` locally whenever touching `src/manifest.json`, `src/pages.json`, `vite.config.ts`, `src/main.ts`, `src/app/core/`, or `src/uni_modules/`.
  - Note: Any change to `src/manifest.json` native modules/permissions or `src/uni_modules/cams-qr-scanner` requires a full Android cloud APK build (`npm run package:android:cli` or HBuilderX) rather than an incremental WGT patch.
