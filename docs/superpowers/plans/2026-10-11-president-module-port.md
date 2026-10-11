# President Module Port (H5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the Flutter app's president (organization management) core loop into the uni-app H5 app, entered via a role-conditional card on the Me page.

**Architecture:** A new `src/modules/president/` Vue module with 8 pages pushed on the normal navigation stack. Role detection is a plain background `GET /auth/me` call on the Me page (`home.vue`) — no auth-store, token, cache, or middleware changes. The backend 403 is the authority; the client role check is a UI affordance only. Data layer follows the existing `api.constants.ts` → `*.api.ts` → models-with-mappers pattern.

**Tech Stack:** uni-app (Vue 3 + TypeScript + Vite), uview-plus components, uqrcodejs for QR rendering. Flutter app at `/home/chandra/Projects/camps_app` is the behavioral source of truth for every ported screen.

**Spec:** `docs/superpowers/specs/2026-10-11-president-module-port-design.md`

## Global Constraints

- No new npm dependencies. No changes to `src/app/store/auth.store.ts`, `src/app/core/middlewares/auth.middleware.ts`, `src/app/core/bootstrap/auth.bootstrap.ts`, or `src/app/data/models/auth.models.ts`.
- No automated tests (explicitly deferred by decision). Every task verifies via `npm run build:h5` plus the manual smoke steps listed.
- API payloads/responses are snake_case exactly as the backend/Flutter app defines them; view models are camelCase, converted by `map*` functions in model files (existing pattern in `src/app/data/models/activity.models.ts`).
- Visual design follows `DESIGN.md` ("Vibrant Campus"): white cards, 24px radius large containers, 16–20px padding, 20px page side margins, gradient primary buttons, pill filter chips and status tags. Improve on Flutter's UI where H5 idioms are clearer; do not copy Flutter layouts blindly.
- Existing reuse (do not reimplement): `getActivities` (supports `org_id`/`status`/`skip`/`limit`), `getActivityRegistrations`, `reviewRegistration` in `src/app/data/api/activities.api.ts`; `meRequest` in `src/app/data/api/auth.api.ts`; `request`/`ApiError` (`error.statusCode`) in `src/app/data/api/http.client.ts`; `unwrapApiPayload` + mappers in `src/app/data/models/activity.models.ts`; `resolveQrBaseUrl` in `src/app/core/utils/attendance-links.ts`; UQRCode usage pattern in `src/modules/volunteer/pages/volunteer-shift.vue`.
- Every president page must be registered in `src/pages.json`, `APP_ROUTES`, and `PROTECTED_ROUTES` (`src/app/routes/app-routes.ts`).
- Every president page calls `usePresidentOrg()` on load; no active president role → toast + `uni.reLaunch` to the Me page (`APP_ROUTES.STUDENT_HOME`).

## Review Focus

The spec is a vision; these are the inputs/conditions most likely to break a user, and the task step that pins each:

1. **Role fetch failure on the Me page must never log the user out** — `home.vue` uses `meRequest()` directly, never `hydrateSessionFromServer()` (which calls `logout()` on failure). Pinned in Task 4 manual check: kill backend, load Me page → session survives, no card.
2. **Non-president deep link to any `/president/*` route** → toast + bounce to Me page. Pinned in Task 2 (composable) and Task 3 manual check.
3. **403 mid-flow (demoted president)** → `handlePresidentApiError` → toast + reLaunch Me page; every page's catch uses it. Pinned in Task 12 manual check.
4. **Bare-array vs enveloped responses** — `GET /activities`, `GET .../attendance-roster`, `GET /attendance/sessions/{id}/windows` return bare arrays; others may wrap in `data`/`result` → always `unwrapApiPayload` + `Array.isArray` guard. Pinned in Task 1 mapper steps.
5. **UTC time handling** — `registration_open`/`registration_close` and session `start_time`/`end_time` are sent as UTC ISO strings; `session_date` is `YYYY-MM-DD` derived from the UTC start (matches Flutter). Pinned in Task 5 (sessions) and Task 6 (wizard).
6. **Publish guard** — publish only allowed when status is DRAFT and the activity has ≥1 session; backend rejects otherwise, but the UI must block with a message (Flutter `validateForPublish`). Pinned in Task 5.
7. **`GET /activities/{id}/registrations` serves two contracts** — plain registrations list vs. pending-applications payload with `questionnaire_schema` + answers, depending on how it's parsed. Pinned in Tasks 10 and 11.
8. **Session QR encodes the public attendance link, never the raw token** — `{base}/attendance?token={qr_token}` (Flutter `RouteUtils.buildStandardAttendanceLink`). Pinned in Task 7.

---

### Task 1: President data layer (endpoints, models, api module)

**Files:**
- Modify: `src/app/core/constants/api.constants.ts` (append `PRESIDENT_ENDPOINTS`)
- Create: `src/app/data/models/president.models.ts`
- Create: `src/app/data/api/president.api.ts`

**Interfaces:**
- Consumes: `request` from `src/app/data/api/http.client.ts`; `unwrapApiPayload` from `src/app/data/models/activity.models.ts`; `ActivitySummary`, `ActivityListParams`, `ActivityRegistrationsResponse`, `ReviewRegistrationRequest/Response` from `src/app/data/models/activity.models.ts`.
- Produces (exact exports, used by Tasks 2–11):
  - `PRESIDENT_ENDPOINTS`: `CREATE_ACTIVITY: '/activities'`, `DETAIL(activityId)`, `PUBLISH(activityId)`, `SESSIONS(activityId)`, `SESSION(activityId, sessionId)`, `CANCEL_REGISTRATION(activityId, studentId)`, `ROSTER_SUMMARY(activityId)`, `ROSTER(activityId)`, `SESSION_STATS(activityId, sessionId)`, `WINDOW_STATS(activityId, windowId)`, `SESSION_WINDOWS(sessionId)`, `WINDOW(windowId)`, `WINDOW_ACTIVATE(windowId)`, `WINDOW_DEACTIVATE(windowId)`, `WINDOW_EXTEND(windowId)` — all path builders take `number | string` like the existing constants. Paths (relative to `/api`): `/activities/{id}/publish`, `/activities/{id}/sessions`, `/activities/{id}/sessions/{sid}`, `/activities/{id}/registrations/{student_id}/cancel`, `/activities/{id}/attendance-roster/summary`, `/activities/{id}/attendance-roster`, `/attendance/activities/{aid}/sessions/{sid}/stats`, `/attendance/activities/{aid}/windows/{wid}/stats`, `/attendance/sessions/{sid}/windows`, `/attendance/windows/{wid}`, `/attendance/windows/{wid}/activate`, `/attendance/windows/{wid}/deactivate`, `/attendance/windows/{wid}/extend`.
  - `president.models.ts`:
    - `interface OrgRoleSummary { org_id: number; org_name: string; role: string; is_active: boolean }`
    - `function getActivePresidentRole(rawRoles: unknown): OrgRoleSummary | null` — accepts `unknown` (it's read from `AuthMeResponse`'s index signature), returns first entry with `role === 'PRESIDENT' && is_active === true`, else `null`; tolerates missing/non-array input.
    - `type ActivityStatusFilter = 'DRAFT' | 'PUBLISHED' | 'COMPLETED'`
    - `interface PresidentActivitySession { id: number; activity_id: number; session_number: number; session_date: string; start_time: string; end_time: string; location?: string; status: string }`
    - `interface ActivityDetailWithSessions { id: number; title: string; status: string; sessions: PresidentActivitySession[] }` + `function mapActivityDetailWithSessions(raw: unknown): ActivityDetailWithSessions` (sessions default `[]`; extra fields dropped).
    - `type QuestionType = 'text' | 'single_choice' | 'multiple_choice' | 'boolean' | 'url' | 'number'`
    - `interface CreateQuestionPayload { id: string; type: QuestionType; label: string; required: boolean; max_length?: number; options?: string[]; min?: number; max?: number }`
    - `interface CreateActivityPayload { org_id: number; title: string; description?: string; category?: string; type: string; required_platform_for_competition?: string; max_participants?: number; has_waitlist: boolean; waitlist_max?: number; registration_open: string; registration_close: string; priority_departments?: string[]; requires_approval: boolean; questionnaire_schema?: { questions: CreateQuestionPayload[] }; reviewer_emails?: string[] }` — consumed as-is by Task 6, which builds it directly from wizard form state (`questionnaire_schema`/`reviewer_emails` omitted unless `requires_approval`).
    - `interface CreateSessionPayload { session_date: string; start_time: string; end_time: string; location?: string }`
    - `interface SessionMutationResponse { session_id: number; activity_id: number; status?: string; message?: string }`
    - `interface AttendanceRosterSummary { activity_id: number; activity_title: string; total_sessions: number; total_registered: number; sessions: Array<{ session_number: number; date: string; completed_count: number }> }` + `mapAttendanceRosterSummary`
    - `interface RosterStudent { student_number: string; name: string; completed_sessions: number }` + `mapRosterStudents(raw: unknown): RosterStudent[]` (bare array)
    - `interface SessionAttendanceStats { session_id: number; session_number: number; session_date: string; location?: string; activity_id: number; activity_name: string; total_registered: number; total_windows: number; completion_stats: { completed_all: number; completed_partial: number; completed_none: number }; windows: Array<{ window_id: number; window_number: number; opens_at: string; closes_at?: string; is_active: boolean; is_expired: boolean; total_scanned: number; scan_percentage: number }> }` + mapper
    - `interface WindowAttendanceStats { window_id: number; window_number: number; opens_at: string; closes_at?: string; is_active: boolean; is_expired: boolean; activity_id: number; activity_name: string; session_number: number; total_registered: number; total_scanned: number; students: Array<{ student_id: number; student_number: string; name: string; scanned: boolean; scanned_at?: string }> }` + mapper
    - `interface AttendanceWindow { id: number; session_id: number; window_number: number; qr_token: string; opens_at: string; closes_at?: string; is_active: boolean; attendance_mode?: string }` + `mapAttendanceWindows(raw: unknown): AttendanceWindow[]` (bare array)
    - `interface CreateAttendanceWindowPayload { /* copy field-for-field from Flutter's CreateAttendanceWindowRequest in camps_app/lib/app/data/models/attendance_window.dart */ }`
  - `president.api.ts` functions (all `async`, all `unwrapApiPayload` except bare-array ones which also `Array.isArray`-guard):
    - `getActivityDetailForPresident(activityId: number): Promise<ActivityDetailWithSessions>`
    - `createActivity(payload: CreateActivityPayload): Promise<{ id: number }>` (POST, expect 201)
    - `publishActivity(activityId: number): Promise<void>` (PATCH, no body)
    - `createSession(activityId: number, payload: CreateSessionPayload): Promise<PresidentActivitySession>`
    - `updateSession(activityId: number, sessionId: number, payload: CreateSessionPayload): Promise<PresidentActivitySession>` (PATCH)
    - `deleteSession(activityId: number, sessionId: number): Promise<SessionMutationResponse>` (DELETE)
    - `cancelRegistration(activityId: number, studentId: number): Promise<void>` (POST)
    - `getAttendanceRosterSummary(activityId: number): Promise<AttendanceRosterSummary>`
    - `getAttendanceRoster(activityId: number, params: { sort_by?: string; min_sessions?: number; attended_session?: number; missed_session?: number; q?: string }): Promise<RosterStudent[]>` (bare array; only set active filters in the query string)
    - `getSessionAttendanceStats(activityId: number, sessionId: number): Promise<SessionAttendanceStats>`
    - `getWindowAttendanceStats(activityId: number, windowId: number): Promise<WindowAttendanceStats>`
    - `getSessionWindows(sessionId: number): Promise<AttendanceWindow[]>` (bare array)
    - `createAttendanceWindow(sessionId: number, payload: CreateAttendanceWindowPayload): Promise<AttendanceWindow>`
    - `activateAttendanceWindow(windowId: number): Promise<void>` / `deactivateAttendanceWindow(windowId: number): Promise<void>` (POST, no body)
    - `extendAttendanceWindow(windowId: number, additionalMinutes: number): Promise<void>` (POST `{ additional_minutes }`, clamp 1–120 client-side)
    - `deleteAttendanceWindow(windowId: number): Promise<void>` (DELETE)

- [ ] **Step 1: Add `PRESIDENT_ENDPOINTS` to `src/app/core/constants/api.constants.ts`** with the exact paths listed above, following the existing `VOLUNTEER_ENDPOINTS` style.
- [ ] **Step 2: Create `src/app/data/models/president.models.ts`** with the types and mappers above. Mappers defensively coerce (default missing primitives, drop malformed entries); reference response shapes in Flutter's `camps_app/lib/app/data/models/` (`activity_models.dart`, `attendance_roster_models.dart`, `session_attendance_stats.dart`, `window_attendance_stats.dart`, `attendance_window.dart`) for field semantics. For `CreateAttendanceWindowPayload`, copy the fields from Flutter's `CreateAttendanceWindowRequest`.
- [ ] **Step 3: Create `src/app/data/api/president.api.ts`** with the functions above, modeled on `activities.api.ts` (`request` + `unwrapApiPayload` + mapper).
- [ ] **Step 4: Verify** — `npm run build:h5` succeeds.
- [ ] **Step 5: Commit** — `feat(president): data layer — endpoints, models, api module`

---

### Task 2: `usePresidentOrg` composable + 403 error handler

**Files:**
- Create: `src/modules/president/composables/use-president-org.ts`

**Interfaces:**
- Consumes: `meRequest()` from `src/app/data/api/auth.api.ts`; `getActivePresidentRole`, `OrgRoleSummary` from `src/app/data/models/president.models.ts`; `APP_ROUTES`, `toPageUrl` from `src/app/routes/app-routes.ts`; `ApiError` shape (`statusCode`) from `src/app/data/api/http.client.ts`.
- Produces:
  - `export interface PresidentOrgContext { orgId: number; orgName: string }`
  - `export function usePresidentOrg(): { org: Ref<PresidentOrgContext | null>; isLoading: Ref<boolean>; load: () => Promise<PresidentOrgContext | null> }` — `load()` calls `meRequest()`, extracts `organization_roles` from the response (untyped field via index signature; pass to `getActivePresidentRole`), sets `org` or `null`. Callers invoke it in the page's `onLoad`/`onShow`.
  - `export function bounceOutOfPresidentArea(): void` — `uni.showToast({ title: "You don't have management access", icon: 'none' })` then `uni.reLaunch({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) })`.
  - `export function handlePresidentApiError(error: unknown): boolean` — if `(error as ApiError)?.statusCode === 403` → `bounceOutOfPresidentArea()` and return `true`; else return `false` (caller shows its own generic toast).
  - Recommended page usage pattern (document as a comment in the file): `const { org, load } = usePresidentOrg(); onLoad(async () => { const ctx = await load(); if (!ctx) return bounceOutOfPresidentArea(); … })`; every `catch` calls `handlePresidentApiError(e)` first.
- [ ] **Step 1: Create the composable file** with the three exports above.
- [ ] **Step 2: Verify** — `npm run build:h5` succeeds.
- [ ] **Step 3: Commit** — `feat(president): usePresidentOrg composable and 403 bounce handler`

---

### Task 3: President activity list page

**Files:**
- Create: `src/modules/president/pages/president-activity-list.vue`
- Modify: `src/app/routes/app-routes.ts` (`APP_ROUTES.PRESIDENT_ACTIVITY_LIST = 'modules/president/pages/president-activity-list'`, add to `PROTECTED_ROUTES`)
- Modify: `src/pages.json` (register page, `navigationBarTitleText: "My Activities"`)

**Interfaces:**
- Consumes: `usePresidentOrg`, `bounceOutOfPresidentArea`, `handlePresidentApiError` (Task 2); `getActivities`, `ActivitySummary`, `ActivityListParams` from existing activities api/models; `APP_ROUTES`, `toPageUrl`.
- Produces: route `PRESIDENT_ACTIVITY_LIST` (no params). "Create activity" button is added in Task 6, not here.

- [ ] **Step 1: Register the route** in `app-routes.ts` + `pages.json` (protected).
- [ ] **Step 2: Build the page.** onLoad: `load()` org context or bounce. Tabs: `All | Draft | Published | Past` mapping to `status` = none / `'DRAFT'` / `'PUBLISHED'` / `'COMPLETED'` (Past = COMPLETED only, matching Flutter). Fetch `getActivities({ org_id: org.orgId, status, skip, limit: 20 })`; infinite scroll via `onReachBottom` appending `skip += 20`; pull-down refresh resets. Tab bar = pill filter chips (gradient active per DESIGN.md). Each row: title, status tag (pill badge), category/type badge, dates, participant count — card styling per DESIGN.md. Empty and loading states per the student `activity-list.vue` conventions. Catch: `handlePresidentApiError` then generic toast.
- [ ] **Step 3: Verify** — `npm run build:h5`; then `npm run dev:h5` and confirm as a **non-president** that a direct URL to `/#/modules/president/pages/president-activity-list` bounces to the Me page with the toast.
- [ ] **Step 4: Commit** — `feat(president): president activity list with status tabs`

---

### Task 4: Me-page president card

**Files:**
- Modify: `src/modules/student/pages/home.vue`
- Modify: `src/pages.json` (rename `navigationBarTitleText` of `modules/student/pages/home` from "Student Home" to "Me")

**Interfaces:**
- Consumes: `meRequest()` from `src/app/data/api/auth.api.ts`; `getActivePresidentRole`, `OrgRoleSummary` from `src/app/data/models/president.models.ts`; `APP_ROUTES`, `toPageUrl`.
- Produces: nothing for other tasks — the card is the sole entry point.

- [ ] **Step 1: Role fetch.** Page-local `ref<OrgRoleSummary | null>` filled by a background `meRequest()` call fired at the same lifecycle moment as the existing `loadVolunteerWindow()` — read `organization_roles` off the response and pass to `getActivePresidentRole`. **Do not** use `hydrateSessionFromServer()` (it logs out on failure). Any failure: leave the ref `null`, no toast (volunteer-card convention).
- [ ] **Step 2: Card UI.** A `president-card` block rendered only when the ref is non-null, structured exactly like the adjacent `volunteer-card` (kicker "Manage organization · President", title = `org_name`, button "Manage") with DESIGN.md feature-card styling. Tap → `uni.navigateTo(toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST))`. A user who is both volunteer and president sees both cards.
- [ ] **Step 3: Verify** — `npm run build:h5`; manual: president account sees the card and lands on the activity list; general student sees no card; with the backend stopped, load the Me page → no card, session still authenticated.
- [ ] **Step 4: Commit** — `feat(president): Manage-Organization card on Me page`

---

### Task 5: President activity detail — sessions management + publish

**Files:**
- Create: `src/modules/president/pages/president-activity-detail.vue`
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_ACTIVITY_DETAIL`, protected) and `src/pages.json` (title "Manage Activity", accepts `?activityId=`)

**Interfaces:**
- Consumes: Task 2 composable; `getActivityDetailForPresident`, `createSession`, `updateSession`, `deleteSession`, `publishActivity`, `CreateSessionPayload`, `ActivityDetailWithSessions`, `PresidentActivitySession` (Task 1).
- Produces: route `PRESIDENT_ACTIVITY_DETAIL?activityId={id}` — the hub page every other president screen is reached from (links added by Tasks 7, 8, 10).

- [ ] **Step 1: Register the route** (protected, `activityId` query param).
- [ ] **Step 2: Page.** onLoad: load org or bounce; fetch `getActivityDetailForPresident(activityId)`. Header: title, status tag, Publish button (see Step 3). Session list: one row per session (`session_number`, date, start–end time, location, status tag), each opening an add/edit sheet.
- [ ] **Step 3: Session add/edit/delete.** A bottom-sheet form (uview-plus popup) with date picker + start/end time pickers + optional location. On save: build `CreateSessionPayload` where `start_time`/`end_time` are **UTC ISO strings** and `session_date` is `YYYY-MM-DD` derived from the UTC start (match Flutter). Create → `createSession`; edit → `updateSession`; delete → confirm dialog → `deleteSession`. Refresh the list after each mutation; catch `handlePresidentApiError` first.
- [ ] **Step 4: Publish.** Button visible only when `status === 'DRAFT'`; client-side pre-check mirroring Flutter `validateForPublish` (must be DRAFT and ≥1 session, else blocking toast); confirm dialog → `publishActivity` → refresh status to PUBLISHED.
- [ ] **Step 5: Verify** — `npm run build:h5`; manual as president: add/edit/delete a session, publish blocked with 0 sessions, publish succeeds after adding one.
- [ ] **Step 6: Commit** — `feat(president): activity detail — sessions management and publish`

---

### Task 6: Create-activity wizard

**Files:**
- Create: `src/modules/president/pages/create-activity.vue`
- Create: `src/modules/president/components/question-builder-sheet.vue`
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_CREATE_ACTIVITY`, protected) and `src/pages.json` (title "Create Activity")
- Modify: `src/modules/president/pages/president-activity-list.vue` (add the "Create activity" FAB/button → this route)

**Interfaces:**
- Consumes: Task 2 composable; `createActivity`, `CreateActivityPayload`, `CreateQuestionPayload`, `QuestionType` (Task 1); `APP_ROUTES`.
- Produces: `question-builder-sheet.vue` props/emits: `modelValue: CreateQuestionPayload[]`, emits `update:modelValue` — manages add/remove/reorder + per-type fields (options for single/multiple choice; max_length for text; min/max for number; required toggle for all).

- [ ] **Step 1: Register the route** + add the Create button to the activity list (Task 3 intentionally deferred this).
- [ ] **Step 2: Wizard shell.** Single page, five internal steps with a step indicator: **Basic info** (title, description, category, type, optional competition platform) → **Application** (`requires_approval` toggle; when on: question-builder sheet + reviewer emails field) → **Capacity** (`max_participants`, `has_waitlist`, `waitlist_max`) → **Registration window** (`registration_open`/`registration_close` date-time pickers) → **Review** (read-only summary). Per-step validation blocks Next (required: title, type, both datetimes; capacity rules: `max_participants > 0`, waitlist max only when waitlist on; approval rules: ≥1 question, choice types need ≥1 option, reviewer emails valid format when non-empty). Back navigation within the wizard allowed; page back-button with dirty state → confirm dialog before leaving.
- [ ] **Step 3: Submit.** Build `CreateActivityPayload` directly from wizard form state — `org_id` from `usePresidentOrg`, `registration_open`/`registration_close` as **UTC ISO strings** (Flutter sends UTC), `questionnaire_schema`/`reviewer_emails` omitted unless `requires_approval`. POST → success toast → `uni.redirectTo` to `PRESIDENT_ACTIVITY_DETAIL?activityId={new id}` so the president adds sessions next (sessions are NOT part of the create body — Flutter creates them afterwards).
- [ ] **Step 4: Verify** — `npm run build:h5`; manual: full create flow for both approval and non-approval activities; validation blocks at each rule above; back-button confirm on dirty form.
- [ ] **Step 5: Commit** — `feat(president): create-activity wizard with questionnaire builder`

---

### Task 7: Session detail — windows, QR display, window lifecycle

**Files:**
- Create: `src/modules/president/pages/president-session-detail.vue`
- Modify: `src/app/core/utils/attendance-links.ts` (add `buildStandardAttendanceLink`)
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_SESSION_DETAIL`, protected) and `src/pages.json` (title "Session")
- Modify: `src/modules/president/pages/president-activity-detail.vue` (session rows now navigate here with `?activityId=&sessionId=`)

**Interfaces:**
- Consumes: Task 1 `getSessionWindows`, `createAttendanceWindow`, `activateAttendanceWindow`, `deactivateAttendanceWindow`, `extendAttendanceWindow`, `deleteAttendanceWindow`, `AttendanceWindow`, `CreateAttendanceWindowPayload`; Task 2 composable; `resolveQrBaseUrl`; UQRCode pattern from `volunteer-shift.vue` (`new UQRCode()`, set data/level, `make()`, render to canvas/node).
- Produces: `export function buildStandardAttendanceLink(baseUrl: string, token: string): string` in `attendance-links.ts` — returns `${stripTrailingSlash(baseUrl)}/attendance?token=${encodeURIComponent(token)}` (mirrors Flutter `RouteUtils.buildStandardAttendanceLink`; `App.vue` already maps public `/attendance` to the internal attendance-entry page).

- [ ] **Step 1: Add `buildStandardAttendanceLink`** to `attendance-links.ts` next to `buildVolunteerAttendanceLink`.
- [ ] **Step 2: Register the route** + wire session rows on the activity-detail page to navigate here.
- [ ] **Step 3: Page.** onLoad: load org or bounce; `getSessionWindows(sessionId)`. Per window card: number, opens/closes time, active/expired status tag, and its actions — Activate/Deactivate (POST, toggle), Extend (+minutes prompt, 1–120), Delete (confirm dialog), Show QR. "Add window" button opens a create-window sheet using `CreateAttendanceWindowPayload` (fields per Flutter's request model).
- [ ] **Step 4: QR display.** Render `buildStandardAttendanceLink(resolveQrBaseUrl(import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL ?? '', window.location.origin), window.qr_token)` with UQRCode (same canvas approach as `volunteer-shift.vue`); tap → fullscreen overlay with a larger QR (Flutter `qr_code_fullscreen_view` equivalent). **Never encode the raw qr_token** — always the public link.
- [ ] **Step 5: Verify** — `npm run build:h5`; manual as president: create window → QR renders → scan/open the link on a student phone lands on the attendance flow; activate/deactivate/extend/delete all mutate and refresh.
- [ ] **Step 6: Commit** — `feat(president): session detail — attendance windows and QR`

---

### Task 8: Attendance roster page

**Files:**
- Create: `src/modules/president/pages/president-roster.vue`
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_ROSTER`, protected) and `src/pages.json` (title "Attendance Roster")
- Modify: `src/modules/president/pages/president-session-detail.vue` (add "View roster" link → `?activityId=`)

**Interfaces:**
- Consumes: `getAttendanceRosterSummary`, `getAttendanceRoster`, `AttendanceRosterSummary`, `RosterStudent` (Task 1); Task 2 composable.
- Produces: route `PRESIDENT_ROSTER?activityId={id}`.

- [ ] **Step 1: Register the route** + roster link on session detail.
- [ ] **Step 2: Page.** Load summary once on open (header stat line "N students · M sessions"; session filter options labeled "Session k · completed/total"; `total_sessions` is the per-row denominator). Rows: name, student number, `completed_sessions / total_sessions` progress. Filters (chips/dropdown per DESIGN.md): session attended / session missed (from summary `sessions[]`), search `q` (≥1 char, name or student number), sort (`sessions_asc` default | `sessions_desc` | `name`). Refetch rows only when a filter changes; keep active-filter params only in the query (backend 400s invalid params — pass only set values). Catch: `handlePresidentApiError` then generic toast.
- [ ] **Step 3: Verify** — `npm run build:h5`; manual as president: summary header, each filter, search, sort; empty-filter-result state.
- [ ] **Step 4: Commit** — `feat(president): attendance roster with filters`

---

### Task 9: Session stats page with window drill-down

**Files:**
- Create: `src/modules/president/pages/president-session-stats.vue`
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_SESSION_STATS`, protected) and `src/pages.json` (title "Session Stats")
- Modify: `src/modules/president/pages/president-session-detail.vue` (add "View stats" link → `?activityId=&sessionId=`)

**Interfaces:**
- Consumes: `getSessionAttendanceStats`, `getWindowAttendanceStats`, `SessionAttendanceStats`, `WindowAttendanceStats` (Task 1); Task 2 composable.
- Produces: route `PRESIDENT_SESSION_STATS?activityId={id}&sessionId={id}`.

- [ ] **Step 1: Register the route** + stats link on session detail.
- [ ] **Step 2: Page.** Header: session number, date, location, activity name. Completion stat cards (`completed_all` / `completed_partial` / `completed_none`, styled as feature cards). Window summary list (number, opens–closes, active/expired tag, scanned count, scan %). Tap a window row → lazy `getWindowAttendanceStats` → expand inline section listing students (name, student number, scanned ✓/✗, timestamp). Catch: `handlePresidentApiError` then generic toast.
- [ ] **Step 3: Verify** — `npm run build:h5`; manual: stats render, window drill-down loads on tap.
- [ ] **Step 4: Commit** — `feat(president): session stats with window drill-down`

---

### Task 10: Registrations management page

**Files:**
- Create: `src/modules/president/pages/president-registrations.vue`
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_REGISTRATIONS`, protected) and `src/pages.json` (title "Registrations")
- Modify: `src/modules/president/pages/president-activity-detail.vue` (add "Registrations" link → `?activityId=`)

**Interfaces:**
- Consumes: `getActivityRegistrations(activityId, status?)`, `ActivityRegistrationsResponse` (existing, Task: reuse); `cancelRegistration`, `ActivityStatusFilter` (Task 1); Task 2 composable; Task 11's route (link added in Task 11).
- Produces: route `PRESIDENT_REGISTRATIONS?activityId={id}`.

- [ ] **Step 1: Register the route** + registrations link on activity detail.
- [ ] **Step 2: Page.** Header stats from the response (`registered_count`, `waitlist_count`, `available_spots`). Client-side status tabs (All / Registered / Withdrawn / Cancelled) — Flutter fetches once and filters locally; `registrations[]` rows show name, university id, department, status tag, registered_at. `waitlist_entries[]` shown as a second section with position + status (WAITING/PROMOTED/EXPIRED). Row action "Cancel registration" → confirm → `cancelRegistration(activityId, registration.student_id)` → refetch. Link/button "Review applications" → `PRESIDENT_APPLICATION_REVIEW?activityId=` (Task 11 adds the route constant first; add this button in Task 11 if the constant doesn't exist yet). Catch: `handlePresidentApiError` then generic toast.
- [ ] **Step 3: Verify** — `npm run build:h5`; manual: list, tab filter, cancel with confirm, refetch reflects cancellation.
- [ ] **Step 4: Commit** — `feat(president): registrations management with cancellation`

---

### Task 11: Application review page

**Files:**
- Create: `src/modules/president/pages/president-application-review.vue`
- Modify: `src/app/routes/app-routes.ts` (`PRESIDENT_APPLICATION_REVIEW`, protected) and `src/pages.json` (title "Review Applications")
- Modify: `src/modules/president/pages/president-registrations.vue` (add the "Review applications" button → this route)
- Possibly modify: `src/app/data/models/activity.models.ts` (extend `mapActivityRegistrationsResponse` **minimally** if it currently drops `questionnaire_schema` or per-registration `questionnaire_answers` — the existing student reviewer flow may already carry them; check `src/modules/student/pages/activity-registrations.vue` first and reuse whatever it consumes)

**Interfaces:**
- Consumes: `getActivityRegistrations` (same endpoint, second contract — Review Focus #7), existing `reviewRegistration(activityId, registrationId, payload)` + `ReviewRegistrationRequest { is_approved: boolean; review_note?: string }` + `ReviewRegistrationResponse` (existing, reuse).
- Produces: route `PRESIDENT_APPLICATION_REVIEW?activityId={id}`.

- [ ] **Step 1: Register the route** + the button on the registrations page.
- [ ] **Step 2: Verify the existing payload handling** — read `activity-registrations.vue` + `mapActivityRegistrationsResponse`; if `questionnaire_schema` and registration-level `questionnaire_answers` are already mapped, reuse them; otherwise extend the mapper minimally (do not create a parallel parser — one endpoint, one contract parser per Review Focus #7).
- [ ] **Step 3: Page.** Client-side tabs All / Pending / Reviewed (Pending = `status === 'PENDING_APPROVAL'`). Rows: name, university id, department, status tag, registered_at → tap opens detail (same page or popup) rendering each question from `questionnaire_schema` with the applicant's answer (options/links/booleans formatted per question type). Actions: Approve (optionally review note) / Reject (review note) → `reviewRegistration(activityId, registration.id, { is_approved, review_note? })` → toast from `response.message`, refetch. Catch: `handlePresidentApiError` then generic toast.
- [ ] **Step 4: Verify** — `npm run build:h5`; manual: pending list, answer rendering per question type, approve and reject round-trip, Reviewed tab shows outcomes.
- [ ] **Step 5: Commit** — `feat(president): application review with questionnaire answers`

---

### Task 12: Final wiring and end-to-end smoke

**Files:**
- Review-only pass over: `src/pages.json`, `src/app/routes/app-routes.ts`, all files from Tasks 1–11.

- [ ] **Step 1: Wiring audit.** All 8 president pages present in `pages.json`, `APP_ROUTES`, and `PROTECTED_ROUTES`; every intra-module navigation target resolves; no president page imports student-only pages; every page's catch calls `handlePresidentApiError` first; no changes leaked into auth store/middleware/models (Global Constraints).
- [ ] **Step 2: Full build** — `npm run build:h5` succeeds.
- [ ] **Step 3: End-to-end smoke as a president account** (manual, `npm run dev:h5` against a backend with a president user): Me card → list → create wizard (with questionnaire) → activity detail → add session → session detail → create window → QR renders as a public link → roster + stats links → registrations → cancel one → application review → approve one. Confirm a demoted/removed-role case: while on any president page, revoke the president role server-side, trigger an action → 403 → toast + bounce to Me page + card gone after next Me-page load (Review Focus #3).
- [ ] **Step 4: Commit** — `chore(president): wiring audit and smoke fixes`
