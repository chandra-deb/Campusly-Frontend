# Final-review remediation report

**Date:** 2026-11-17

**Worktree/branch:** `/home/chandra/.local/share/opencode/worktree/995fd1/feat/special-checks`, `feat/special-checks`

**Starting HEAD:** `07b5a37`

**Implementation commit:** `f44ca44` — `fix(special-checks): resolve entries and guard async page lifecycles`

**Report commit:** follow-up `docs(special-checks): record final remediation evidence` (contains this report).

## Outcome

Addressed **I1–I8** in one remediation wave, with **42 new behavioral regressions** executing production SFC scripts, API wrappers and templates. The complete focused run is **61 passed, 0 failed**, including all 19 existing feature data-layer tests. Typecheck and H5 build pass. The full suite remains red **only** on the explicitly excluded baseline failure: **286 passed / 287 tests**.

No subagents, backend changes, merges, pushes or remote changes. The user reference `docs/FRONTEND_SPECIAL_CHECKS_API_GUIDELINE.md` remains untracked. No unrelated baseline test was edited or suppressed.

## Implementation and coverage

| Issue | Production remediation | Deterministic regression evidence |
|---|---|---|
| **I1: activity identity/reachability** | Removed the fictional `activityId` field from `VolunteerShiftInfo`/its mapper. Known president activity/session/list callers and copied links carry the actual activity ID; the public H5 link redirect preserves it. The shift page consumes that query. Session-only Home/deep-link routes resolve ownership through existing authenticated activity list/detail requests, matching **exact session IDs**, never titles or `sessionId` as `activityId`. Missing/failed context exposes a separate retry instead of guessing. | Actual `startVolunteerShift` wrapper + mapper receive a real-shaped response **without `activity_id`**. Known-ID and session-only entries navigate to activity **789**, not session **12**. Pagination beyond the first 100 activities, identical-title nonmatches, unmatched context, retry without reacquiring the shift, and all three known president caller functions are exercised. |
| **I2: independent shift eligibility** | Track successful shift acquisition separately from attendance phase/window availability. Put the Special Check entry outside attendance-only branches. Preserve the no-attendance-window message/QR behavior; acquired shifts can still open Special Check. End confirmation, summary and best-effort release also work for acquired no-window shifts. | Both known and resolved activity entry paths run with and without `active_windows`. No-window cases render the attendance message **and** reachable Special Check, expose end confirmation and release the acquired shift on unmount. Failed acquisition cannot navigate. |
| **I3: camera ownership** | Serialize camera transitions through one promise chain. Invalidate pending work synchronously, retain the exact instance until `start()` settles, then stop/clear canceled instances before another start. Check eligibility after `nextTick()` and after startup. | Deferred permission/start + tab, hide, window close and unmount; rapid manual/scan toggles during startup; asynchronous stop + immediate return to scan. Stub explicitly rejects `stop()` before startup completes and asserts no simultaneous live owners. Cleanup targets the canceled instance, not its replacement. |
| **I4: lifecycle eligibility** | One eligibility predicate requires mounted, visible, ready, on-shift, open-window and scan-tab state. Exiting eligibility invalidates callbacks and reconciles teardown. Error/403/closed/off-shift/hide states release the reader; recovery creates a fresh reader. Late status/mutation/search work is guarded on disposal; hidden/disposed mutations cannot create result timers. Returning from hide revalidates even if initial loading was still pending. Status errors have retry and retain server messages. | Status resolution after hide/unmount cannot create camera/timers; pre-mount camera exclusion; running camera teardown/recovery on network error, 403, closure, off-shift and hide; old-reader callbacks cannot POST even after recovery; delayed mutation responses after unmount cannot create banner/timers. Camera denial retains manual fallback. Expired-QR 400 refreshes context and restarts if still open. |
| **I5: refresh ordering** | Volunteer and president loads use monotonic request generations for success/error/finally commits. Every mutation-triggered refresh actually issues a request, even behind earlier I/O; nothing is dropped via a busy early return. Volunteer poll ticks avoid superseding unfinished status I/O on slow networks; explicit mutation refreshes still run. President disposal invalidates pending loads/actions. | Newer closed/count snapshots beat older open/count responses and older errors in both roles. President older-first failure cannot overwrite pending newer state/loading. Closing/opening during a prior load preserves the requested post-action snapshot. Volunteer mutation-during-load and slow-poll tests prove a subsequent refresh actually runs and wins. |
| **I6: QR render generations** | Activation invalidates prior render generations, clears secret-bearing/visible old QR state and suspends the timer. HMAC commits require the same activation, render and interval generation. Tick cannot rotate during refresh. | Old secret-A HMAC remains pending while refresh clears the display/timer and issues secret B. B renders successfully; completing A afterward cannot replace B. Production QR render modules are asserted, not just token mocks. |
| **I7: disposal/secrets** | Student disposal invalidates activation/render/history generations before clearing the timer, secret, activation response, payload and QR modules. Every asynchronous state/timer commit checks disposal/current generation. | Unmount during deferred activation, HMAC generation and history fetch; later completion cannot restore secrets, payload, modules, history or a timer. |
| **I8: independent history** | History is outside all QR-phase branches, with independent loading/error/empty states and retry. Errors retain prior readable history; a blank server error still gets an error fallback instead of false “empty.” History can load even if activity context is missing. | SSR of the **actual template** after `my-qr` 400 still shows nonempty history and the QR error. Separate loading, failure/retry, empty and blank-server-message cases are rendered and asserted. |

### Authorized identity sources

Read-only backend inspection confirmed:

- `/home/chandra/Projects/CAMS/app/schemas/volunteer.py:122–147`: `StartShiftResponse` has `session_id`, not `activity_id`.
- `/home/chandra/Projects/CAMS/app/api/endpoints/activities.py:81–104`: `GET /activities`, authenticated-user permission, explicit status filter, `skip` and `limit` (maximum 100).
- Same file `327–348`: `GET /activities/{activity_id}`, **any authenticated user**, complete details including sessions. This is not a president-only permission source.
- `/home/chandra/Projects/CAMS/app/models/enums.py:21–28`: all six supported activity statuses used by fallback discovery.
- Existing frontend `getActivities`, `ACTIVITY_ENDPOINTS.DETAIL` and the shared `request` client provide these supported sources.

Known callers bypass discovery; session-only fallback walks paginated status lists and verifies detail ownership. Any failed lookup remains honest/retryable. It does not invent a session-detail route, assume volunteer registration, call a privileged session-management API, or infer identity from an activity title.

### Test harness

`src/modules/volunteer/tests/special-check-harness.mjs` compiles the production Vue SFC setup script with `@vue/compiler-sfc` and TypeScript, uses real Vue refs/computeds/watchers, captures mounted/unmounted/uni lifecycle hooks, and injects API/scanner dependencies and per-instance fake timers. Templates compile and SSR-render through Vue. It does not test source strings or grep for implementation text.

New test files:

- `src/modules/volunteer/tests/special-check-entry.test.mjs` — **10 tests**.
- `src/modules/volunteer/tests/special-check-scan-lifecycle.test.mjs` — **22 tests**.
- `src/modules/student/tests/special-check-qr-lifecycle.test.mjs` — **7 tests**.
- `src/modules/president/tests/special-check-refresh.test.mjs` — **3 tests**.

Also replaced the pre-existing hypothetical shift-mapper fixture with the real contract (no added test count).

## RED → GREEN evidence

The following commands were run before the relevant fixes; logs are session-local under `/tmp/opencode`.

### Initial page races (I3–I8)

```sh
node --test src/modules/volunteer/tests/special-check-scan-lifecycle.test.mjs src/modules/student/tests/special-check-qr-lifecycle.test.mjs src/modules/president/tests/special-check-refresh.test.mjs > /tmp/opencode/special-check-races-red.log 2>&1
```

**RED:** exit 1, **24 tests / 24 assertion failures**. Examples: pending startup relinquished/cleared too early; camera remained running after hide/error; old open/old count or old error replaced newer state; old QR remained during refresh; late activation restored `late-secret`; late HMAC restored `456:789:late-token`; closed-window HTML lacked `Past activity`.

After the lifecycle/generation/order fixes, the same three-file command redirected to `/tmp/opencode/special-check-races-green.log` exited 0: **24/24 passed** (before additional coverage was added).

### Entry integration (I1–I2)

```sh
node --test src/modules/volunteer/tests/special-check-entry.test.mjs > /tmp/opencode/special-check-entry-red.log 2>&1
```

**RED:** exit 1, **8 tests / 7 failed / 1 passed**. Actual no-`activity_id` shift responses had no reachable entry, no-window attendance errors hid it, context retry did not exist, and the known caller omitted activity ID. Failed-acquisition exclusion was already correct.

An intermediate run exposed incomplete strict-discovery fixtures (corrected to include backend-guaranteed `org_id/status/type/has_waitlist`, without weakening production validation). Once entry resolution passed, adding no-window end-confirmation assertions produced **6 passed / 2 failed**:

```sh
node --test src/modules/volunteer/tests/special-check-entry.test.mjs > /tmp/opencode/special-check-entry-modal-red.log 2>&1
```

Moved only end confirmation/summary outside the attendance-active branch. Both no-window cases then passed. Final expanded entry suite: **10/10**.

### Related lifecycle/error regressions found during implementation

```sh
node --test src/modules/student/tests/special-check-qr-lifecycle.test.mjs > /tmp/opencode/special-check-history-red.log 2>&1
node --test src/modules/volunteer/tests/special-check-scan-lifecycle.test.mjs > /tmp/opencode/special-check-scan-revalidation-red.log 2>&1
node --test src/modules/volunteer/tests/special-check-scan-lifecycle.test.mjs > /tmp/opencode/special-check-hide-poll-red.log 2>&1
```

- History RED: **6 passed / 1 failed**; blank server error rendered false empty history. Added a nonempty fallback error.
- Scan-revalidation RED: **19 passed / 1 failed**; reader count remained 1 rather than restarting after expired-QR 400 with an open window. Revalidation now leaves eligibility, then reacquires on fresh status.
- Hide/poll RED: **20 passed / 2 failed**; returning during initial load made only 1 request instead of fresh revalidation; repeated slow-poll ticks made 3 requests instead of preserving the unfinished poll. Added return revalidation and poll-only in-flight avoidance; explicit mutation refresh remains unrestricted.

One supplementary happy-path test initially accessed a reader before the queued `nextTick()` startup. Corrected that test to flush the lifecycle queue; production assertions were not relaxed.

## Final verification (after all production changes, before implementation commit)

### Focused regressions + all existing feature data-layer tests

```sh
node --test src/modules/volunteer/tests/special-check-entry.test.mjs src/modules/volunteer/tests/special-check-scan-lifecycle.test.mjs src/modules/student/tests/special-check-qr-lifecycle.test.mjs src/modules/president/tests/special-check-refresh.test.mjs src/app/core/crypto/special-check.test.mjs src/app/data/models/special-check.models.test.mjs src/app/data/models/volunteer-shift-activity.test.mjs src/app/data/api/special-checks.api.test.mjs > /tmp/opencode/special-check-focused.log 2>&1
```

**Exit 0. 61 tests, 61 passed, 0 failed/cancelled/skipped.** Direct Node invocation emitted the existing module-type warning for directly imported TypeScript files; no test was suppressed.

### Typecheck, H5 build and full suite

```sh
npm run type-check > /tmp/opencode/special-check-typecheck.log 2>&1
npm run build:h5 > /tmp/opencode/special-check-build.log 2>&1
npm test > /tmp/opencode/special-check-full-suite.log 2>&1
git diff --check
```

| Command | Result |
|---|---|
| `npm run type-check` | **Exit 0**, `vue-tsc --noEmit`, no errors. |
| `npm run build:h5` | **Exit 0**, `DONE Build complete.` Existing outdated Browserslist database warning and uni-app update notice; no build errors. |
| `npm test` | Run **once** near final commit. **Exit 1**, **287 total / 286 passed / 1 failed**, 0 cancelled/skipped. Exactly the known baseline failure below. |
| `git diff --check` | **Exit 0**, no whitespace errors. |

Unchanged full-suite baseline failure:

```text
src/modules/student/tests/activity-browse-template.test.mjs:21:1
activity browse filters upcoming and ongoing activities without archive or TBA views
ReferenceError: uni is not defined
  at getStorageValue
  at hasPresidentShortcut
```

This is the previously reported **244/245** baseline plus **42 passing** remediation tests. It was neither fixed nor hidden.

## Remaining manual limitations / concerns

- **No unresolved I1–I8 implementation blocker identified by these checks.**
- No real camera, permission UI, optical QR, rear-camera, WeChat/iOS webview or mounted-browser device pass was possible here. The scanner stub certifies application ownership/order/eligibility, not hardware/browser behavior. Real H5 camera and mandatory manual-fallback smoke checks remain required before release.
- No live authenticated deployed-backend requests were made. Endpoint authorization/response evidence is from the available backend source plus production-wrapper integration tests, not deployment certification.
- Session-only fallback can require many read-only list/detail requests when the activity is far into discovery; known-ID callers avoid that cost. UI shows context loading and offers honest retry on failure/no match.
- Native/MiniProgram camera support remains out of scope.
- Prior nonblocking cosmetic/navigation deferrals were not expanded into unrelated changes.
