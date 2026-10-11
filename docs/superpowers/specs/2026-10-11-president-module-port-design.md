# President Module Port — Design

Date: 2026-10-11
Status: Approved (conversation), pending spec review

## Context

The H5 app (uni-app + Vue 3 + TypeScript) currently implements only the student
side. The Flutter app (`camps_app`) has a president (organization management)
side that we are porting. A president is a regular student who additionally
holds an active `OrganizationRole.role = "PRESIDENT"` for an organization, as
reported by `GET /auth/me` (`organization_roles[]`).

Decision: presidents are never a separate account type. The management side is
entered from the existing "Me" page (`src/modules/student/pages/home.vue`),
following the same pattern as the volunteer duty card.

## Decisions (from brainstorming)

1. **Entry point: conditional card on the Me page.** `home.vue` already renders
   a volunteer duty card conditionally on a background API call. The president
   entry is a card of the same shape, shown only when the user holds an active
   president role.
2. **Role check is a plain background call on the Me page.** `home.vue` calls
   the existing `meRequest()` (`GET /auth/me`) on load, alongside the existing
   `loadVolunteerWindow()`. No auth-store involvement, no caching, no TTL, no
   login/middleware changes. Data is always fresh by construction.
3. **No role guard in navigation middleware.** Same as Flutter: entry is only
   via the card; the backend 403 is the authority. Stale links or demoted users
   hit 403 and are bounced back with a toast.
4. **Scope: core management loop first.** Activity list, create wizard,
   sessions, session QR, roster, stats, registrations, application review.
   Everything else is a later phase.
5. **No automated tests for now** (explicitly deferred). Verification is
   manual.

## Part 1 — Entry mechanism (Me page)

### Role fetch

- `home.vue` fires a background `meRequest()` on load (same lifecycle moment as
  `loadVolunteerWindow()`), storing the result in page-local state.
- From the response it reads `organization_roles[]`, typed via a small
  standalone interface (e.g. `OrgRoleSummary { orgId; orgName; role;
  isActive }`) defined in the president module's models file — `auth.models.ts`
  is not modified.
- The first **active** president role is used (`isActive === true` and
  `role === 'PRESIDENT'`), matching Flutter's `UserModel.isPresident` /
  `presidentRole` rule.
- Any failure (network, 401 after failed refresh, malformed payload) hides the
  card silently — the existing convention for the volunteer card.

### President card

- Rendered only when an active president role exists; invisible to everyone
  else. A user who is both a volunteer and a president sees both cards.
- Visual: same structure as `volunteer-card` — kicker ("Manage organization ·
  President"), title (org name), action button ("Manage") navigating via
  `uni.navigateTo` to the president activity list.
- Optional page-title rename of `home.vue` from "Student Home" to "Me" /
  "Profile" in `pages.json` (cosmetic, one line).

## Part 2 — President module

Location: `src/modules/president/`, consistent with the module layout already
used by `auth`, `student`, and `volunteer`.

### Pages

1. **`president-activity-list.vue`** — "My activities" for the president's org:
   status tabs (All / Draft / Published / Past), activity cards, "Create
   activity" action. Port of Flutter `PresidentActivitiesView`.
2. **`create-activity.vue`** — create wizard as a single page with internal
   steps (basic info → schedule & sessions → capacity → application questions →
   review & submit), with a step indicator. Wizard state lives in one place;
   leaving with unsaved input triggers a confirm dialog. Port of Flutter's
   `create_activity_wizard.dart` and its step views, including the question
   builder and reviewer search as in-page sheets/modals.
3. **`president-activity-detail.vue`** — one activity's management view:
   session list, edit session, entry points to registrations and session
   detail. Port of `activity_sessions_view.dart` (plus `PresidentActivityDetail`
   equivalents).
4. **`president-session-detail.vue`** — session QR display for check-in (with
   fullscreen expansion), session meta, links to roster and stats. Port of
   `president_session_detail_view.dart`.
5. **`president-roster.vue`** — attendance roster: summary counts, filters,
   per-student attendance rows. Port of `attendance_roster_view.dart`.
6. **`president-session-stats.vue`** — completion stats and per-window scan
   summaries. Port of `session_stats_view.dart` / `window_stats_view.dart`.
7. **`president-registrations.vue`** — registrant list with cancel
   registration. Port of `activity_registrations_view.dart`.
8. **`president-application-review.vue`** — pending questionnaire applications
   (list reached from registrations) with approve/reject on detail. Port of
   `pending_applications_view.dart` / `application_review_detail_view.dart`.

All pages are registered in `src/pages.json` and `APP_ROUTES`
(`src/app/routes/app-routes.ts`) and added to `PROTECTED_ROUTES`.

### Data layer

- `PRESIDENT_ENDPOINTS` constant group in
  `src/app/core/constants/api.constants.ts`, ported from Flutter's
  `api_constants.dart` "President Only" endpoints.
- Thin API module `src/app/data/api/president.api.ts`, models in
  `src/app/data/models/president.models.ts` (including `OrgRoleSummary` and
  the `/auth/me` org-roles shape), repository following the existing
  `activities.repository.ts` pattern.
- President pages remain separate from student pages (as in Flutter), but
  shared request/response models and helpers are reused where they already
  exist (e.g. activity/session models).

### State & org context

- No global store. Per-page local state plus a small `usePresidentOrg()`
  composable that fetches `/auth/me` itself on mount (president-only traffic,
  so the extra call is confined to the ~1% of users who use these pages) and
  exposes `orgId`/`orgName` derived from the first active president role. The
  Me page does not pass role data through navigation params — navigation
  carries only the usual entity ids (activityId, sessionId, etc.). If no
  active president role is found on a president page (deep link, demotion),
  show a toast and navigate back to the Me page — replacing Flutter's
  `StateError` guard.

### Error handling

- **403 from any president endpoint** (demoted user, stale link): toast
  ("You don't have management access"), navigate back to the Me page. The next
  Me-page load re-fetches roles, so the card state corrects itself.
- **401**: existing http-client behavior (refresh once, retry; logout on
  failure) applies unchanged.
- **Network errors on load**: follow the app's existing conventions —
  non-blocking, hide-on-failure for background checks, inline retry affordance
  for primary lists.

## Visual design

Ported screens must not be a 1:1 copy of the Flutter UI. They follow this
app's own design language (see `DESIGN.md`, "Vibrant Campus"):

- Card-based layouts on the light theme background; white standard cards with
  soft diffused shadows, 24px radius for large containers, 16–20px internal
  padding, 20px page side margins.
- Primary actions as gradient buttons (theme diagonal gradient) with a soft
  colored shadow; secondary actions white/outline.
- Status and type indicators as pill badges with tinted backgrounds
  (Draft/Published/Past tags; activity type badges per DESIGN.md).
- Status tabs and list filters as pill-style filter chips (active = gradient,
  inactive = light grey).
- Use uview-plus components consistent with the existing student pages; keep
  density and typography (weight-based hierarchy) consistent with
  `activity-list.vue` and `home.vue`.
- Improvements over Flutter are encouraged where the H5 idioms are clearer
  (e.g. native-feeling bottom sheets for question building/reviewer search,
  pull-to-refresh on lists, skeleton/empty states matching student pages).

## Out of scope (later phases)

- Stamp rules & stamp eligibility screens
- Eligibility CSV/Excel import check
- Volunteer management (assign/list/remove volunteers, scan feed, shift
  summary)
- Competition import results, JSON payload preview
- Messages/notifications
- Admin (non-president) role
- Any auth-store/role caching or middleware role guards
- Automated tests (deferred by decision)
