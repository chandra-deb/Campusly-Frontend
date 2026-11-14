# Campusly Social Writing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver compact, title-free campus posting and conversation on the existing landing route, with truthful upcoming discovery and complete activity browsing.

**Architecture:** Evolve the existing writing contracts, editor, feed, detail, and public components. Separate activity classification, complete discovery loading, visible-time scheduling, and presentation. Preserve session-generation guards and server-authoritative mutations; backend compatibility is a deployment prerequisite, not something frontend fixtures can prove.

**Tech Stack:** Vue 3 Composition API, TypeScript, uni-app H5, uview-plus, scoped SCSS/design tokens, Node test runner and existing TypeScript/SFC test harnesses.

**Spec:** `docs/superpowers/specs/2026-11-15-campus-social-writing-design.md`

## Global Constraints

- White cards on `#F5F5F5`, existing typography and icons, rounded surfaces, and the `#E63946` → `#FF8C42` gradient for primary actions and accents.
- Retain current tab labels, destinations, and conditional Manage visibility. Do not change the default landing route.
- No photos, rich text, sharing, new reactions, gamification, autosave, browser persistence of private text, or new atomic publication endpoint.
- Do not change daily publication frequency, body-length limits, comment limits, or collection eligibility rules.
- Show the nearest six qualifying activities, sorted by start time ascending; compute the cap from the complete result set.
- Do not substitute registration dates for event dates. Honor timestamp offsets and display local time.
- At the exact start/end boundary, use start ≤ now and end ≤ now as elapsed.
- Post requests omit title; never send dummy titles or relax unrelated response validation.
- Keep public projections separate from owner/private models. Clear private in-memory text on account change and ignore late results.
- Published identity and activity links are immutable. Anonymous-to-named transitions require explicit consent.
- No required preview, general posting confirmation, persistent Save draft button, or user-performed save prerequisite.
- Preserve expected_version, same-resource uncertainty recovery, server posting availability, qualifying-read timers, moderation, and comment restrictions.
- Interactive icon controls have accessible names, focus indicators, and minimum 44×44 CSS-pixel targets.
- Backend-dependent acceptance remains blocked until exercised against a compatible backend.

## Review Focus

1. A server ignoring activity offsets or returning a repeated page must not yield a falsely complete archive or an infinite request loop (Task 2).
2. A title-free legacy response containing unexpected private fields must remain readable without leaking those fields or the anonymous author's identity (Task 1).
3. A page hidden across an event boundary or a device waking after a long timer must reclassify immediately on return (Task 3).
4. Navigation chosen before a failed save, double click, or account switch must never execute later against stale private state (Task 7).
5. A refreshed feed failing after students have scrolled must preserve visible posts, pagination continuity, and a retryable refresh error (Tasks 4 and 9).

## Execution and baseline

- [x] Read the approved spec and inspect existing routes, activity repository/API, writing contracts/mappers, editor and feed safeguards, and tests.
- [x] Prepare and self-review this plan against spec sections 1–12.
- [ ] Human reviews this plan and selects Native or Subagent-driven execution before product changes.
- [ ] At execution start, use the worktree skill for isolation and record `git status --short`.
- [ ] Run `npm test`, `npm run type-check`, and `npm run build:h5` before changes. Record each command's exit status and pre-existing failures in `docs/superpowers/plans/2026-11-15-campus-social-writing-verification.md`; do not relabel existing failures as passes.

## File structure and ownership

Existing responsibilities remain in place:

- `src/app/data/models/writing/{contracts,mappers,fixtures}.ts`: title-free wire types and safe public/owner projections.
- `src/app/data/api/writing/posts.ts`: established post endpoints; no new publication endpoint.
- `src/modules/writing/composables/use-post-editor.ts`: private persistence, validation, versioning and recovery.
- `src/modules/writing/composables/use-writing-feed.ts`: cursor list loading and refresh state.
- `src/modules/writing/composables/use-post-detail.ts`: full-post state and qualifying-read lifecycle.
- Existing writing pages/components: social presentation, permissions, comments and collections.
- `src/app/data/repositories/student-activities.repository.ts`: retain unrelated registration/progress methods.

New focused units:

- `src/modules/student/utils/activity-discovery.ts`: pure classification, sorting, preview and boundary calculation.
- `src/app/data/repositories/activity-discovery.repository.ts`: exhaustive published/completed pagination, duplicate detection and explicit incomplete-data errors.
- `src/modules/student/composables/use-activity-discovery.ts`: independent discovery loading, visible-time boundary scheduling, lifecycle cleanup.
- `src/modules/student/components/{activity-strip,activity-discovery-card}.vue`: upcoming preview and familiar browse card respectively.
- `src/modules/student/pages/activity-browse.vue`: browse/date/type filters, separate from Home.
- `src/modules/writing/components/post-action-row.vue`: presentation-only icon/count row.
- `src/modules/writing/composables/use-post-actions.ts`: reusable list/detail like mutation state and authoritative reconciliation.
- `src/modules/writing/composables/use-writing-access.ts`: config loading, student eligibility and explicit disabled/error state.
- `src/modules/writing/composables/use-writing-leave-guard.ts`: navigation intent and browser unload handling, extracted from editor composable.
- `src/modules/writing/components/{composer-leave-sheet,post-menu}.vue`: accessible leave choices and permission-driven contextual actions.
- `src/modules/writing/styles/social-writing.scss`: opt-in writing-local surface/control styles, not a global override.

## Task 1: Title-free client contract and backend handoff

**Files:** Modify `src/app/data/models/writing/{contracts,mappers,fixtures}.ts`, their `mappers.test.mjs`, `src/app/data/api/writing/{posts.ts,api.test.mjs}`; create `docs/superpowers/plans/2026-11-15-campus-social-writing-backend-contract.md`.

**Interfaces:** Remove post `title` from `PublicPostSummary`, `OwnerPostDetail`, `CreatePostRequest`, and inherited update requests. Remove title limits from `WritingLimits`. Keep excerpt/body/count, collection names, activity titles and all permission/version fields unchanged. Existing mapper names and endpoint signatures remain.

- [ ] Add failing tests named `title-free public and owner posts map without title`, `config and state require only body/comment/link limits`, and `legacy titles and injected private keys do not enter public projections`. Assert missing body/count/permissions still fail, anonymous author is null and links are empty, and collection/activity titles survive.
- [ ] Run `node --test src/app/data/models/writing/mappers.test.mjs`; expect failures for missing title/title limits before implementation.
- [ ] Change contracts/mappers/fixtures, removing only post titles and title limits. Add API tests asserting title-free create/update payloads and expected_version publication; preserve allowlisted response mapping.
- [ ] Run `node --test src/app/data/models/writing/mappers.test.mjs src/app/data/api/writing/api.test.mjs`; expect PASS. Other dependent tests/types will be migrated in their owning tasks, not weakened.
- [ ] Write backend handoff: title-free draft create/load/update; create → publish → list → detail → edit; body-derived excerpt; database title compatibility; collection/moderation identification by ID/body; no anonymous identity leakage. Document actual endpoint payloads from `posts.ts` and required response fields from contracts. Mark live verification BLOCKED until backend access is available. Do not invent a capability flag or claim deployment readiness.
- [ ] Commit this task's files with `refactor: support title-free writing contracts`.

## Task 2: Shared activity policy and exhaustive discovery repository

**Files:** Create `src/modules/student/utils/{activity-discovery.ts,activity-discovery.test.mjs}` and `src/app/data/repositories/{activity-discovery.repository.ts,activity-discovery.repository.test.mjs}`. Modify `src/app/data/api/activities.api.ts` only for strict discovery response handling if needed; retain existing consumers' API behavior. Update backend handoff from Task 1.

**Interfaces:** Export `ActivityBucket = 'upcoming' | 'ongoing' | 'past' | 'tba'`; `classifyActivity(activity: ActivitySummary, now: number): ActivityBucket | null`; `sortActivities(items: ActivitySummary[], bucket: ActivityBucket): ActivitySummary[]`; `upcomingPreview(items: ActivitySummary[], now: number): ActivitySummary[]`; `nextActivityBoundary(items: ActivitySummary[], now: number): number | null`. Export `getDiscoveryActivities(fetchPage = getActivities): Promise<ActivitySummary[]>`, with injected function signature `(params: ActivityListParams) => Promise<ActivitySummary[]>`.

- [ ] Add table-driven failing tests: exclude DRAFT/CANCELLED; COMPLETED is Past even without dates; missing/invalid start, supplied invalid end and end-before-start are TBA; missing end is instantaneous; exact start transitions to Ongoing or Past and exact end to Past; offset-equivalent timestamps classify identically. Assert upcoming/ongoing ascending start, past descending end/start, deterministic ID ties/TBA ordering, no mutation of input, and nearest six from more than 100 shuffled records.
- [ ] Run `node --test src/modules/student/utils/activity-discovery.test.mjs`; expect missing-module failure.
- [ ] Implement pure utilities using event timestamps only. Sort invalid completed timestamps after valid dated Past entries with deterministic ID ties. Boundary calculation returns the nearest strictly future valid discovery start/end.
- [ ] Add repository failing tests: fetch multiple PUBLISHED and COMPLETED pages using limit 100 and skip advanced by received page length, continue until an empty page (do not assume server honors requested page size); deduplicate IDs; reject a repeated/nonadvancing page, malformed response and mid-pagination failure without returning partial success. Assert no registration-history personalization.
- [ ] Implement repository; make discovery malformed-response handling explicit rather than letting `getActivities` turn malformed data into an empty list. Keep legacy callers unaffected. Confirm API documentation or live evidence for `skip`, `limit`, and completed discovery before declaring exhaustion reliable; record unverified support as a release blocker.
- [ ] Run `node --test src/modules/student/utils/activity-discovery.test.mjs src/app/data/repositories/activity-discovery.repository.test.mjs`; expect PASS.
- [ ] Commit with `feat: classify and paginate campus activity discovery`.

## Task 3: Visible-time activity state, strip and browse route

**Files:** Create `src/modules/student/composables/{use-activity-discovery.ts,use-activity-discovery.test.mjs}`, `src/modules/student/components/{activity-strip,activity-discovery-card}.vue`, `src/modules/student/pages/activity-browse.vue`, and `src/modules/student/tests/activity-browse.test.mjs`; modify `src/app/routes/{app-routes.ts,writing-routes.test.mjs}` and `src/pages.json`.

**Interfaces:** `useActivityDiscovery(fetchAll = getDiscoveryActivities)` returns refs `items`, `loading`, `error`, `now`, computed `preview`, and methods `load(): Promise<void>`, `setVisible(visible: boolean): void`, `dispose(): void`. `ActivityStrip` accepts `activities`, `loading`, `error`; emits `retry`, `browse`, `open(activityId)`. Browse registers `APP_ROUTES.STUDENT_ACTIVITY_BROWSE = 'modules/student/pages/activity-browse'` with the same protection as existing student activity discovery.

- [ ] Write failing tests with controlled clock/timers: only one active load; refresh error retains old data; reset invalidates late results; nearest boundary reclassifies; hidden page cancels timer; show after start/end or device sleep recalculates immediately; long timeout is safely capped and recomputed; cleanup cancels timers. Use writing session-reset hooks where discovery state shares a session lifecycle.
- [ ] Run `node --test src/modules/student/composables/use-activity-discovery.test.mjs`; expect FAIL.
- [ ] Implement composable scheduling using Task 2 utilities, uni page show/hide and H5 visibility callbacks. Components display local event times and conservative registration labels: valid window/capacity may establish closed/not-started/full, but approval/priority/unknown conditions must not imply registration is open. Test absent/invalid registration dates.
- [ ] Add browse/strip rendering tests: next card partially exposed, no auto-rotation, six-card maximum, empty strip collapsed but browse remains reachable, retry shown on error; default Upcoming plus Ongoing/Past/Dates TBA and familiar ALL/GENERAL/WORKSHOP/COMPETITION filters; explicit archive entry; no draft/cancelled items or extra bottom tabs.
- [ ] Implement browse, preserving activity detail links and showing incomplete discovery as an error, never an empty complete archive. Register route without changing default routes/tab destinations.
- [ ] Run `node --test src/modules/student/composables/use-activity-discovery.test.mjs src/modules/student/tests/activity-browse.test.mjs src/app/routes/writing-routes.test.mjs`; expect PASS.
- [ ] Commit with `feat: add upcoming activity strip and archive browsing`.

## Task 4: Retained-refresh feed, access state and shared like mutations

**Files:** Modify `src/modules/writing/composables/{use-writing-feed.ts,use-post-detail.ts,f1.test.mjs}`; create `src/modules/writing/composables/{use-post-actions.ts,use-writing-access.ts,social-state.test.mjs}`.

**Interfaces:** Preserve feed `load(refresh?: boolean): Promise<void>` and returned `items/loading/error/hasMore/reset`; add `refreshError` and `refreshing` refs. Successful refresh replaces the first page/cursor atomically; failed refresh retains items and previous cursor. `useWritingAccess(client = api)` returns `config`, `loading`, `error`, `enabled`, `canCompose`, `load`, `reset`, `dispose`, deriving student eligibility from the existing auth store. `usePostActions(client = api)` returns per-ID `pending` and `errors`, `toggleLike(post: PublicPostSummary): Promise<boolean>`, `reset`, `dispose`.

- [ ] Add failing tests: network refresh retains existing items/cursor and sets refreshError; later page failure retains items; deduplication and nonoverlapping pagination; refresh supersedes old pagination; session reset ignores late page/config/like responses. Disabled config suppresses mutation entries, config failure is not an empty feed, nonstudents retain public reads but cannot compose.
- [ ] Run `node --test src/modules/writing/composables/f1.test.mjs src/modules/writing/composables/social-state.test.mjs`; expect FAIL on new behavior.
- [ ] Implement atomic refresh state and explicit access/config lifecycle. Likes use existing like/unlike endpoints, serialize per ID, and apply server `has_liked/like_count`; retain authoritative state on failure with per-ID retryable errors rather than requiring feed reload. Share this mutation logic with detail without moving read timing into cards. Invalidate affected public lists through a session-scoped notification/revision mechanism in existing `utils/memory.ts`, with no post/private text cache.
- [ ] Add tests for zero counts, two rapid like taps, unlike, failure leaving authoritative counts intact, detail/list invalidation, and session reset clearing pending state. Do not increment views in any list.
- [ ] Run the two test files again; expect PASS with existing read-timer tests unchanged.
- [ ] Commit with `fix: retain writing feeds during refresh and reconcile social actions`.

## Task 5: Shared social cards and contextual conversation

**Files:** Create `src/modules/writing/components/{post-action-row,post-menu}.vue` and `src/modules/writing/styles/social-writing.scss`; modify `components/{post-card,author-label,writing-text,comment-thread,comment-composer,comment-management,report-sheet}.vue`, `pages/post-detail.vue`, `utils/{text.ts,components.test.mjs,writing.test.mjs}`, and `composables/f1.test.mjs`.

**Interfaces:** Action row accepts numeric `likeCount/commentCount/readCount`, boolean `liked/pending/canLike`; emits `like` and `comment`. PostCard retains `open/profile/activity` events and adds `like(postId)`, `comment(postId)`, `menu(postId)`; receives `pending`/`actionError` presentation state. Post menu consumes server viewer permissions and emits edit/delete/report/manage; it owns no API requests. Detail accepts `?id=N&comments=1` for discussion targeting.

- [ ] Add failing rendered/SFC tests: no legacy post title; paragraphs preserved; preview clamped at five lines; server excerpt shorter than body count reveals See more, full short excerpt does not; overflow at narrow widths reveals See more using measured layout, not fabricated text. Icon action row displays all three zero counts once, has pressed/accessibility labels, no visible labels, and noninteractive views. Anonymous authors have no profile navigation.
- [ ] Run `node --test src/modules/writing/utils/components.test.mjs src/modules/writing/utils/writing.test.mjs`; expect FAIL.
- [ ] Implement social components with opt-in scoped styles, avatar initials and anonymous neutral identity. Keep metadata allowlisted, unavailable chips nonclickable, and body wrapping safe for long unbroken text. Measure rendered clipping after layout/resize for text that wraps despite matching excerpt counts.
- [ ] Replace detail title/count/button blocks with shared vocabulary/action row and contextual menu. Retain threaded pagination, replies, reports/categories, hidden/deleted behavior, anonymous-author restriction, destructive confirmations, qualifying-read lifecycle and config fallback. Comment intent scrolls to discussion after content renders; preserve back navigation, with no global bottom tabs on detail/composer.
- [ ] Test owner/viewer menu permissions, destructive cancellation, comment targeting, deleted/hidden states, read timer visibility/threshold and anonymous-author replies. Restyle comment/report controls locally with accessible focus/labels, not functional rewrites.
- [ ] Run `node --test src/modules/writing/utils/components.test.mjs src/modules/writing/utils/writing.test.mjs src/modules/writing/composables/f1.test.mjs`; expect PASS.
- [ ] Commit with `feat: unify social post cards and conversations`.

## Task 6: Direct publication with preserved recovery

**Files:** Modify `src/modules/writing/composables/{use-post-editor.ts,f2.test.mjs}` and `utils/time.ts`; migrate editor fixtures/assertions in existing tests.

**Interfaces:** Editor form becomes `{ body: string; is_anonymous: boolean; activity_ids: number[] }`. Counts becomes `{ body: number | 'Invalid' }`. Remove `preview/showPreview`; `publish(): Promise<boolean>` succeeds only after confirmed publication (including successful same-ID reconciliation). Keep `save(): Promise<boolean>`, stale/uncertainty refs, resource ID recovery and expected_version. Availability gates publication, not composition/draft save.

- [ ] Write failing tests for direct new-post create → publish (without preview/save calls), draft update → publish using returned version, unchanged saved draft → publish, double-tap single request, body validation and unavailable publishing producing no mutation, and omission of title from every request.
- [ ] Run `node --test src/modules/writing/composables/f2.test.mjs`; expect FAIL.
- [ ] Remove title form/validation/preview gate. Validate body with server limits and identity/link invariants before internal persistence. Retain resource ID after successful create, reject uncertain-create retries, reconcile uncertain publication on the same ID, preserve stale-write and in-flight generation checks. Retain current link eligibility rules and authoritative daily limits; do not locally grant slots when a timer expires.
- [ ] Migrate existing safety tests without deleting coverage: publication failure retains body and draft; recoverable retry uses the same ID; ambiguous create does not repeat; recovery failure blocks publishing; stale reload consequence is explicit; 401/403/session loss clears sensitive state; ordinary network errors do not. Assert zero creates after a failed load of an existing draft.
- [ ] Replace technical UTC-first user error wording with friendly next-available local time while keeping server timestamps and refresh scheduling unchanged.
- [ ] Run `node --test src/modules/writing/composables/f2.test.mjs`; expect PASS.
- [ ] Commit with `feat: publish title-free posts directly with safe recovery`.

## Task 7: Composer, privacy controls and safe leave sheet

**Files:** Modify `src/modules/writing/pages/editor.vue`, `components/{activity-picker,anonymous-disclosure}.vue`, `composables/use-post-editor.ts`, `composables/f2.test.mjs`; create `components/composer-leave-sheet.vue`, `composables/use-writing-leave-guard.ts`, `tests/composer.test.mjs`. Remove `components/publication-preview.vue` only after checking all imports/tests are migrated.

**Interfaces:** `useWritingLeaveGuard(dirty: Ref<boolean>, busy: Ref<boolean>, options: { published: Ref<boolean>; save: () => Promise<boolean> })` returns `open`, `choose(choice: 'save' | 'discard' | 'keep'): Promise<void>`, `activate`, `deactivate`, `back`, `dispose`. Store navigation intent only until the sheet resolves, replay once on confirmed save/discard, cancel on session change/dispose. Sheet accepts `open/published/busy/error` and emits `choose`. ActivityPicker emits `requestNamed(activityId)` for an attempted anonymous selection; only parent-confirmed transition atomically adds that eligible ID and switches identity.

- [ ] Add failing guard/UI tests for Save/Discard/Keep writing, successful save then exit, failed/uncertain save stays, existing-draft discard sends neither update nor delete, clean close no prompt, published dirty close only Discard changes/Keep editing, mutation-pending navigation blocked, browser beforeunload warning without network call. Test duplicate choices, session reset while saving and stale navigation intent cancellation.
- [ ] Run `node --test src/modules/writing/tests/composer.test.mjs src/modules/writing/composables/f2.test.mjs`; expect FAIL.
- [ ] Extract navigation interception from editor state into the focused guard and implement custom sheet with focus trap, initial focus, Escape/Keep handling and focus restoration. Cover uni back, application navigation and H5 browser back using supported route lifecycle; native tab-close only gets browser warning. Do not persist local text.
- [ ] Rebuild composer: sticky safe-area top bar Close/Create post/Post or Edit post/Save changes; top avatar/identity/save status and compact settings/removable activity chips; one plain textarea and useful counts. Keep Post usable with keyboard open and at browser zoom; scroll writing area beneath top controls. Navigate to confirmed published detail and announce outcome. Confirmed draft-save-on-exit replays original navigation only once.
- [ ] Add privacy tests: named default; Anonymous changes visible identity; disclosure says administrators can identify authors; linked posts cannot silently turn anonymous; cancelling anonymous activity selection changes neither field; confirming switches and adds chosen eligible link; server max enforced; published identity/link controls visibly locked with persistent explanation. No private account fields reach public author components.
- [ ] Run composer/editor tests again; expect PASS. Verify no preview import/gate or persistent draft-save button remains.
- [ ] Commit with `feat: add social composer and optional draft exit flow`.

## Task 8: Supporting writing surfaces

**Files:** Modify `src/modules/writing/pages/{my-writing,feed,profile,collection-detail,my-collections,collection-editor,activity-reflections}.vue`, `components/{collection-membership-editor,activity-reflections-section,writing-empty-state}.vue`, `composables/{use-my-writing,use-collection-editor}.ts` only as required by title-free navigation/data, and tests `composables/f2.test.mjs`, `tests/reflections.test.mjs`, `utils/components.test.mjs`.

**Interfaces:** All public post lists reuse Task 5 PostCard and Task 4 actions/access state. Private list entries use body previews plus dates; DRAFT opens editor, PUBLISHED opens detail with contextual Edit. Collections retain names/descriptions, memberships, ordering, and existing API signatures.

- [ ] Add failing tests covering each surface's title-free fixture, all PostCard intents, private draft/published navigation, named visible published collection candidates, excerpt/date membership labels, retained collection/activity names and ordering. Preserve activity reflection eligibility/session tests.
- [ ] Run `node --test src/modules/writing/composables/f2.test.mjs src/modules/writing/tests/reflections.test.mjs src/modules/writing/utils/components.test.mjs`; expect FAIL on old title-oriented UI.
- [ ] Implement compact Drafts/Published management, secondary collections entry, public-list action/error integration and local Campusly styles. Update invitation copy without advertising below-minimum posts. Route all public comment intent to detail discussion. Keep collection deletion distinct from post deletion and private list data out of public cards.
- [ ] Run the same tests; expect PASS. Search all writing/model/API consumers for remaining post-title assumptions, including moderation projections; retain unrelated titles and dialog/header props named title.
- [ ] Commit with `feat: align writing profiles collections and management`.

## Task 9: Feed-first Home integration

**Files:** Modify `src/modules/student/pages/activity-list.vue`; create `src/modules/student/tests/social-home.test.mjs`; extend `src/app/routes/writing-routes.test.mjs`.

**Interfaces:** Landing consumes Task 3 discovery, Task 4 feed/access/actions and Task 5 PostCard. It owns only orchestration/navigation and scroll position, not classification or mutation implementations.

- [ ] Add failing tests for exact order: compact existing brand/My Writing, eligible composer entry, Coming up/All activities, cursor posts, unchanged Activity/Progress/conditional Manage/Profile tabs. Assert no carousel, inline editor, promotional banner, or type filters replacing the feed.
- [ ] Run `node --test src/modules/student/tests/social-home.test.mjs src/app/routes/writing-routes.test.mjs`; expect FAIL.
- [ ] Replace landing activity list with independent strip/feed orchestration. Keep All activities reachable even if strip collapses. Use settled independent refreshes so an activity failure cannot hide posts; config failure must show retry/unavailable state, not empty feed. Writing disabled leaves usable activities and suppresses composer/My Writing. Retain student-only mutations and current read-access rules.
- [ ] Test feed failure with working activities, activity failure with working posts, disabled/failed config, pull refresh keeping content, cursor deduplication/concurrency, session change invalidating late results, and return from composer/detail refreshing posts while retaining position where practical. Preserve loaded items on hide within the same session; reset sensitive/session-scoped state on account change. No feed impression read calls.
- [ ] Run Home/route tests and Task 4 state tests; expect PASS.
- [ ] Commit with `feat: make campus landing feed first`.

## Task 10: Acceptance, review and release evidence

**Files:** Create/update `docs/superpowers/plans/2026-11-15-campus-social-writing-verification.md` and backend handoff from Task 1; fix only in-scope issues found in touched files with regression tests.

**Interfaces:** Verification record separates PASS, FAIL, pre-existing failures, NOT RUN and backend BLOCKED; no unexercised acceptance claim.

- [ ] Run `npm test`, `npm run type-check`, `npm run build:h5`; record outputs/exit codes and compare baseline. Any new failure needs a failing regression test before its fix and a passing rerun.
- [ ] Review against every spec section, especially permissions, generation checks, publication uncertainty and unchanged tab visibility; use the requesting-code-review skill before integration.
- [ ] Exercise H5 at 320/375/430 CSS pixels and constrained desktop: Home, browse archive, cards/detail/comments, composer keyboard open and zoom, My Writing/profiles/collections/reflections, anonymous identity and long unbroken text. Record actual browser/device and results, or NOT RUN when unavailable.
- [ ] Verify screen-reader names, keyboard-only focus/menu/sheet return, 44px targets, safe areas, comment deep-link scrolling, browser/route warnings and feed scroll restoration. No color-only state.
- [ ] Against a compatible backend, execute named/anonymous title-free create/post/edit/comment, new and existing draft save/load, stale write, daily availability, permission/moderation and uncertain-result recovery. Verify completed activity access and pagination across more than 100 records. If unavailable, leave both backend dependencies BLOCKED and do not ship/enable the title-free frontend against an incompatible server.
- [ ] Record final evidence and outstanding release dependencies; commit verification documents with `docs: record social writing acceptance and release blockers`.

## Plan self-review

- Spec coverage: activity policy/completeness in Tasks 2–3; data/public privacy in Tasks 1/4; shared posts/conversation in Task 5; direct post/recovery in Task 6; composer/leave/privacy in Task 7; supporting surfaces in Task 8; independent Home/tab behavior in Task 9; accessibility/manual/backend evidence in Task 10.
- Task interfaces keep classification and persistence out of pages and avoid parallel post-card/editor implementations.
- All five Review Focus conditions have explicit owning-task tests. Backend verification is deliberately not substituted with frontend mocks.
- Execution remains pending plan review and selection of execution method; no production implementation has started.
