# AGENTS.md

This file gives Codex CLI project-specific guidance for `/home/kabil/Work/webdev/cams-h5`.

## Project summary

- Stack: `uni-app` + Vue 3 + TypeScript + Vite
- UI library: `uview-plus`
- Targets: H5 and WeChat Mini Program (`mp-weixin`)
- Main app domain: student auth, activities, attendance, progress

This is not a plain browser-only Vue app. Treat it as a cross-platform `uni-app` project first, with WeChat Mini Program compatibility as a core constraint.

## Primary goals when editing

- Preserve compatibility for both H5 and WeChat Mini Program unless the task explicitly says otherwise.
- Prefer `uni.*` APIs over browser APIs.
- Keep page routing and share flows compatible with Mini Program behavior.
- Make small, targeted changes that fit the existing app structure.

## Commands

Install:

```bash
npm install
```

Run H5 locally:

```bash
npm run dev
```

Run WeChat Mini Program build/watch:

```bash
npm run dev:mp-weixin
```

Build WeChat Mini Program:

```bash
npm run build:mp-weixin
```

Type-check:

```bash
npm run type-check
```

When a change touches routing, query params, platform conditionals, API configuration, or page lifecycle behavior, run both:

```bash
npm run type-check
npm run build:mp-weixin
```

## Environment and WeChat setup

- H5 local development may use localhost.
- WeChat Mini Program must use a public `HTTPS` backend.
- For WeChat, `VITE_API_BASE_URL` should be provided via `.env.mp-weixin.local`.
- The WeChat request domain must also be whitelisted in the Mini Program admin console.
- `src/manifest.json` contains the `mp-weixin.appid` value and must be updated for real Mini Program deployment.

Useful env examples already exist:

- `.env.example`
- `.env.mp-weixin.example`

## External API contract workflow

- Treat the backend API as API-first. Before adding or changing a frontend feature, check the OpenAPI spec at `https://dev.nuistcams.me/openapi.json` and prefer an existing endpoint whenever it can support the UI with reasonable mapping.
- Search the API spec first, then inspect existing request modules in `src/app/data/api` and models in `src/app/data/models` before proposing a new endpoint.
- If a matching endpoint exists but the shape is slightly different from the UI need, reuse it when practical and document the gap in the final summary instead of inventing a replacement endpoint.
- If no suitable endpoint exists, do not block the frontend feature. Implement the UI with dummy data or a mock API module that is easy to swap with a real endpoint later.
- Keep dummy data behind the data layer when possible. Prefer mock request functions, mock response mappers, or page-scoped fixtures over hardcoding ad hoc data directly in templates.
- When using dummy data for a missing backend capability, create a GitHub issue in the backend repo `chandra-deb/CAMS` when possible. Use the GitHub CLI with the repo target `chandra-deb/CAMS`.
- Make the dummy contract realistic. Define request and response types that the future backend endpoint can follow so replacement is mostly a wiring change.
- In the final summary, state clearly whether the feature uses an existing backend endpoint or a temporary mock contract.

### Backend handoff issue workflow

- Before creating a new backend issue, search existing issues in `chandra-deb/CAMS` to avoid duplicates. Reuse an existing issue when the request already exists.
- If issue creation is available, open a GitHub issue in `https://github.com/chandra-deb/CAMS`.
- Structure the issue so it is directly actionable for the backend developer.
- Write the `Summary` section in simple, direct language. It should let the backend developer understand the frontend need quickly without opening the frontend code first.
- Make the `Summary` detailed enough to explain the screen, the user action, the current limitation, and the expected backend support, but keep it easy to scan.
- Each issue should include:
  - feature or screen name
  - a clear summary of the user-facing problem and requested backend support
  - why the current API is insufficient
  - proposed HTTP method and path
  - auth requirements or caller role
  - request parameters, query, and body fields
  - response shape with field meanings
  - expected validation or error cases
  - frontend files currently using dummy data
  - migration note describing how to replace the mock with the real endpoint
- If GitHub issue creation is unavailable because `gh` is missing, unauthenticated, or lacks repo access, append the same content to `docs/backend-api-requests.md` as a fallback draft.
- In the final summary, include the backend issue URL or clearly state that the request was recorded only in the fallback Markdown file.

## Architecture map

- `src/App.vue`
  App bootstrap and platform-specific app-entry handling.

- `src/pages.json`
  Page registration and global page styling. Add new pages here.

- `src/manifest.json`
  Platform manifest, including `mp-weixin` settings.

- `src/app/routes/app-routes.ts`
  Central route constants and route helpers. Reuse these instead of hardcoding page paths in multiple places.

- `src/app/core/bootstrap`
  App bootstrap logic.

- `src/app/core/constants`
  API base URL and endpoint constants.

- `src/app/core/services`
  Token storage, refresh flow, pending verification/reset state, other shared services.

- `src/app/core/middlewares`
  Navigation/auth guards.

- `src/app/core/utils`
  Shared helpers. Prefer adding reusable cross-page logic here instead of duplicating it in pages.

- `src/app/data/api`
  Network request functions. Keep direct request calls here.

- `src/app/data/models`
  API response/request types and mapping logic.

- `src/app/store`
  Reactive store-style modules such as auth state.

- `src/modules/auth/pages`
  Auth-related pages.

- `src/modules/student/pages`
  Student-facing activity, attendance, and progress pages.

## Repo conventions

### Navigation

- There is no `vue-router`.
- Use `uni.navigateTo`, `uni.redirectTo`, `uni.reLaunch`, and route helpers from `src/app/routes/app-routes.ts`.
- When passing return URLs or internal destinations, validate them with existing helpers instead of trusting raw strings.

### Networking

- Use the shared `request()` wrapper in `src/app/data/api/http.client.ts`.
- Do not introduce `fetch`, `axios`, or browser-only request helpers unless the task explicitly requires a larger refactor.
- Keep auth token behavior and refresh logic inside the existing API/service layer.

### Query strings and entry params

- Reuse helpers in `src/app/core/utils/query-string.ts`.
- Do not hand-roll `URLSearchParams` logic in multiple pages when shared helpers already cover the need.
- Remember that WeChat entry may arrive via normal query params or `scene`.

### Platform handling

- H5-only logic should be wrapped in conditional compilation blocks such as `#ifdef H5`.
- WeChat-specific logic should use Mini Program-friendly APIs and patterns.
- Avoid leaking browser-only globals into shared code paths.

### Components and markup

- Prefer `view`, `text`, `image`, `button`, and other `uni-app`/Mini Program-safe components.
- `uview-plus` components are already wired through `easycom` in `src/pages.json`.
- For icons, prefer `uview-plus` icons via `<up-icon name="..." size="..." color="..." />` instead of custom SVG/icon libraries unless the task explicitly requires a new asset.
- Before introducing a new icon name, check existing usages in the repo and stay consistent with the current icon vocabulary where possible.
- For brand marks and organization logos, prefer `<image />` with `mode="aspectFit"` inside a styled container when the image should be fully visible; use `aspectFill` only when intentional cropping is desired.
- When a logo may be missing, provide a clean fallback such as initials in an accent card rather than leaving the surface empty.
- Preserve the current visual language unless the task explicitly asks for a redesign.
- Keep UI copy lean. Prefer short labels, values, and clear actions over explanatory sentences.
- Do not add descriptive helper text under section titles, dashboard headings, stat cards, or summary widgets unless it is necessary for the user to complete a task or the user explicitly asks for supporting copy.
- Avoid copy that merely restates what is already obvious from the title, metric, chart, or surrounding context.
- For dense surfaces such as dashboards, cards, and overview screens, default to a clean and minimal layout with the smallest amount of text needed for clarity.

### State and storage

- Use existing auth and pending-state services instead of bypassing them.
- Use `uni` storage wrappers already present in the repo.

## Important do/don't rules

Do:

- Keep new pages registered in `src/pages.json`.
- Reuse route constants from `APP_ROUTES`.
- Prefer shared utilities over repeated page-local helpers.
- Check both type-check and `mp-weixin` build when changing cross-platform behavior.

Do not:

- Introduce `window`, `document`, `localStorage`, `history`, `navigator`, or direct DOM assumptions in shared code.
- Add `vue-router`.
- Build sharing flows around browser URLs only.
- Assume localhost APIs will work in WeChat Mini Program runtime.

## Known project-specific gotchas

- `npm run build:mp-weixin` currently completes with a circular chunk warning involving auth/api refresh code. Treat it as a known warning unless the task is specifically to clean up bundling.
- `src/App.vue` handles H5 public link entry separately from WeChat Mini Program entry behavior.
- Activity sharing and attendance entry already have WeChat-aware behavior; preserve that when editing related pages.

## Preferred workflow for Codex

1. Read the smallest set of files needed to understand the feature area.
2. Check `https://dev.nuistcams.me/openapi.json` and reuse an existing endpoint if one is suitable for the feature.
3. Follow existing module boundaries instead of inventing a new architecture.
4. If a backend endpoint is missing, implement the frontend against dummy data that matches a proposed future contract and create or update a GitHub issue in `chandra-deb/CAMS`.
5. If a change affects navigation, sharing, auth, request configuration, or platform conditionals, consider H5 and WeChat behavior explicitly.
6. After edits, run verification commands relevant to the touched area.
7. In the final summary, call out any remaining manual WeChat steps such as `AppID`, domain whitelist, or env setup, plus the backend issue link or fallback note.

## When adding a new page or flow

- Add the page to `src/pages.json`.
- Add a route constant to `src/app/routes/app-routes.ts` if it should be navigated to by name.
- Use `toPageUrl()` for navigation.
- Think through auth guard behavior if the page is protected.
- Consider whether the flow should support H5 links, Mini Program sharing, QR entry, or `scene`.
