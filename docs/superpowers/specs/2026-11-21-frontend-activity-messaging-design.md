# Activity Messaging — Frontend (H5) Client Milestone Design

**Date:** 2026-11-21 (revised after independent review; live-delivery update added after the backend published its client guide)
**Status:** Design drafted for user review; no implementation authorized by this document

> **Update:** the backend has since implemented live discussion delivery (ADR-0025).
> The WebSocket/ticket contract in its front-end integration guide now governs
> live events; history remains the authoritative render source. Sections 4.5, 5,
> 8.2, 11 and 14 below are updated accordingly. The M1/M5 and permission
> decisions are unchanged.
**Path:** Architectural (brainstorming skill)
**Repo:** `cams-h5` (uni-app Vue 3 / H5). Backend docs were read only; nothing in `~/Projects/CAMS` was modified.

## Status legend

This document deliberately separates claims. Every statement below is tagged with one of:

- **PROPOSED** — a design decision or recommendation in this document; not yet built.
- **IMPLEMENTED** — present in the backend repository per its own record / code (read-only inspection).
- **TESTED** — the backend reports automated evidence for it (not re-run by this frontend work).
- **VERIFIED** — observed directly in either repository during this design or the follow-up review.
- **OPEN** — needs an owner decision before implementation.

No performance measurements, latency figures or benchmarks are claimed here. None were run.

## 1. Goal

Design the **client milestone** for activity messaging in the H5 app: the screens, data layer and client-side behavior that the backend M1 deliberately left out. The backend's own record states:

> "Browser navigation from a shared link, pending/failed-send presentation, notice banners and the mobile discussion screen belong to the client milestone." — `CAMS/docs/engineering/M1_IMPLEMENTATION.md:7` (**IMPLEMENTED** = the statement exists; the client work is **PROPOSED** here)

Success, in the product owner's words (v0.4 spec §1): a student finds the discussion through the link in the Activity Announcement post and can read/send immediately; joined students share one conversation; the president can publish and pin notices and hard-delete the group; the room keeps working when future AI/automation is off or failing.

## 2. Source of truth and authority order

1. Backend repository code (read-only): `app/api/endpoints/activity_chat.py`, `app/services/activity_chat.py`, `app/models/chat.py`, `app/api/exception_handlers.py`.
2. Approved business spec `Campusly_Activity_Messaging_Business_Spec_DRAFT_v0.4.md` and Accepted ADR-0024 in `CAMS/docs/`.
3. `CAMS/docs/engineering/M1_HANDOFF.md` and `M1_IMPLEMENTATION.md` for scope and evidence.

Repository code takes precedence over document assumptions. Where this document proposes something, it says so. An independent read-only review of this design was completed on 2026-11-21; its findings are reflected in this revision.

## 3. What the backend already provides (**IMPLEMENTED**, **TESTED** by backend; not re-verified here)

The backend M1 is on a local feature branch, not merged or deployed. Its contract is concrete and can be coded against now.

All paths begin with `/api`. Discussion base: `/activities/{activity_id}/discussion`. Bearer auth required.

| Operation | Method / path | Request → result |
|---|---|---|
| Share text (manager) | `GET .../announcement-link` | → `{ url, announcement_line }`; `503` while provisioning pending |
| Recover provisioning (manager) | `POST .../recover` | → `{ room_id }` |
| Join | `POST /discussions/join` | `{ token }` → `{ activity_id, room_id }` |
| Send / publish notice | `POST .../messages` | `{ client_message_id (UUID), body, kind: 'text'\|'notice' }` → `ChatMessage`; **201 first commit, 200 on matching retry** |
| History | `GET .../messages?after_sequence=0&limit=50` | → `{ room_id, messages: ChatMessage[], pin: ChatPinAction\|null, last_seen_sequence }` |
| Acknowledge read | `PUT .../read-state` | `{ sequence }` → `{ last_seen_sequence }` (monotonic, capped at room sequence) |
| Pin / unpin | `PUT .../pin` | `{ sequence }` or `{ sequence: null }` → `ChatPinAction` |
| Hard delete | `DELETE ...` | `{ confirmation }` (exact text) → `204` |

`ChatMessage` fields: `id` (UUID string), `room_id`, `sender_id` (int), `president_post` (bool), `client_message_id`, `sequence` (int), `kind`, `body`, `created_at` (ISO timestamp).
`ChatPinAction`: `id` (int|null), `room_id`, `sequence` (int|null — null records an attributed unpin), `actor_id`, `created_at`.

Constraints from code: body 1–4000 chars (whitespace-stripped), 60 new sends per sender per room per minute, page size 1–100 (default 50), history is **ascending and exclusive** of `after_sequence`, dedupe key is `(room, sender, client_message_id)` with matching normalized body/kind.

**Critical route coupling:** the share URL is generated as `{FRONTEND_BASE_URL}/#/pages/discussion/join?token={token}` (`activity_chat.py:98`). The frontend page path and fragment parameter are therefore fixed, not chosen by us. Hash routing is already used by this app (`auth.middleware.ts:89-90`), so the URL is compatible.

The exact delete confirmation text (must match byte-for-byte):

> Permanently delete this group, its membership and all message history? The activity and its registration and attendance records will stay intact. This cannot be undone.

## 4. Locked decisions — do not reopen

Inherited from v0.4 / ADR-0024 / the handoff. These are constraints on this design, not new decisions:

1. One primary room per activity; provisioning happens only on president activity creation. Republish, link-open and session creation never provision. Failure leaves the activity usable with an explicit **"Discussion temporarily unavailable"** state; recovery is idempotent.
2. **Membership is link-join only.** Messaging must never read registration, waitlist or participation-status state. Joining creates no registration record. No participation badges, status labels or status mapping anywhere in messaging UI.
3. No member removal, blocking, suspension, moderation, message edit, per-message delete, read-only state or archived state. Only Exists / Deleted.
4. President-only management flows through one `require_organization_manager(activity_id)` capability on the backend. The frontend must not invent or scatter role logic. **Authority discovery (PROPOSED, locked): the room calls the one read-only manager GET, `getAnnouncementLink()`, as its probe — 403 hides all manager affordances, 200 shows them, 503 shows the provisioning-unavailable banner. Mutating endpoints (recover, publish, pin, delete) are never used to probe.** Extra organizers are out of scope.
5. **Live delivery is implemented (ADR-0025).** Clients open a WebSocket with a 60-second subscription ticket in the first frame, wait for `ready`, and treat events as metadata-only hints. PostgreSQL history with `after_sequence` remains the authoritative render and recovery source; live frames never carry message text.
6. Client supplies a UUID `client_message_id` for every send; replay returns the canonical message rather than a duplicate.
7. Notices and pin state exist in the M1 **API**; the rich notice banner / notice-history UI is explicitly **M5** in the handoff. Do not build M5 UI in this milestone.

## 5. Scope of this client milestone (**PROPOSED**)

**In:** join-by-link page and states; discussion room page (history catch-up, live event hints with reconnect reconciliation, dedupe, composer with pending/failed/retry, read-state ack, notice vs. chat presentation, pinned-notice strip); student re-entry entry on the activity page; president announcement-link share text and idempotent recovery affordance; notice publish / pin / unpin; hard-delete with exact confirmation; data layer (models, error extractor, API client) and node:test coverage.

**Out:** Go/Redis realtime and WebSocket client; AI assistant; scheduled notices; member lists/removal/moderation; message edit/delete; DMs; per-session rooms; rich notice banner and notice-history UI (M5); registration or participation-status integration; backend changes; deployment/publish/Notion; **FR-PRES-01 "number of group members"** — no backend endpoint supplies it, so it is explicitly deferred rather than silently omitted (see §13).

## 6. Approach decision (**PROPOSED**)

Three approaches were considered:

1. Embed discussion UI into existing `activity-detail.vue` / `president-activity-detail.vue`.
2. **Dedicated join page + dedicated discussion page in a new `pages/discussion/` area, with small extensions in existing student and president pages.** (recommended)
3. One generic cross-role chat component reused everywhere.

**Recommendation: Approach 2.** Approach 1 would bloat pages that are already large and mix read-only activity info with a near-live conversation. Approach 3 over-abstracts a single room type and hides role-specific affordances. Approach 2 keeps the join entry point standalone (it must be reachable from a bare link, with no activity context), gives the room its own lifecycle for polling/timers, and matches this repo's established feature-module pattern (`modules/writing`, `modules/volunteer`).

**Page placement is now locked (resolves the earlier OPEN-1):** both pages live under `pages/discussion/` — `pages/discussion/join.vue` and `pages/discussion/room.vue` — so the backend-generated URL and the room target are cohesive. The only hard requirement for join is registration in `pages.json`; it need not be a tabBar or home page.

## 7. Data layer and file-change plan (**PROPOSED**)

Follow the repo's defensive-mapper pattern (see `src/app/data/models/writing/`, `src/app/data/api/writing/posts.ts`, `src/app/data/api/special-checks.api.ts`).

| File | Responsibility |
|---|---|
| `src/app/data/models/discussion.models.ts` | Interfaces + defensive mappers for `DiscussionMessage`, `DiscussionHistory`, `ChatPinAction`, `JoinResult`, `AnnouncementLink`. Keep server strings verbatim for display. |
| `src/app/data/models/discussion-error.ts` | Error extractor reading `message` → `detail` → `error` → status fallback (see below). Precedent for a `detail` fallback exists in `activity.models.ts:700-712` and `student-blocks.models.ts:179-190`. |
| `src/app/data/api/discussion.api.ts` | Typed wrappers over `request()` from `http.client.ts`: `getAnnouncementLink`, `recoverDiscussion`, `joinDiscussion`, `sendMessage`, `getHistory`, `acknowledgeRead`, `pinNotice`, `unpinNotice`, `deleteGroup`. |
| `src/app/data/api/discussion.api.test.mjs` | node:test contract tests with fixtures for 201/200 send, cursor paging, dedupe/sort, pin/unpin, join, and every error status. |
| `src/app/core/constants/api.constants.ts` | add `DISCUSSION_ENDPOINTS` for all eight routes. |
| `src/app/routes/app-routes.ts` | add `DISCUSSION_JOIN` and `DISCUSSION_ROOM` to `APP_ROUTES` **and `PROTECTED_ROUTES`** so the auth guard fires. |
| `src/pages.json` | register `pages/discussion/join` (exact backend path) and `pages/discussion/room`. |
| `src/modules/student/pages/activity-detail.vue`, `src/modules/president/pages/president-activity-detail.vue` | small re-entry / management sections (§8.3, §8.4). |

Design rules:

- **Idempotency key:** generate one `crypto.randomUUID()` per *user send intent*. A retry replays the same key. **Persistence (PROPOSED, locked):** store pending `{clientMessageId, body, kind, activityId}` in `uni.setStorage` keyed per room and restore on page load, because a reload otherwise generates a fresh UUID and could duplicate a send whose response was lost (UC-12). Clear the stored entry only on a canonical response or explicit discard.
- **Status codes:** `request<T>()` discards `statusCode`. Treating 201 and 200 as success is sufficient for the UI (both return the canonical message); no HTTP-layer fork is needed. Extend `request()` minimally only if a test must assert first-commit vs. replay.
- **Ordering/dedupe:** sort by `sequence` ascending; dedupe by both `sequence` and `client_message_id`. Never use client timestamps for order.
- **Error extraction:** discussion endpoints raise raw FastAPI `HTTPException`, whose body is `{"detail": "..."}` (`activity_chat.py:33-35, 64, 90, 138, 155, 186, 190, 250, 263`), while custom CAMS exceptions produce `{"error", "message", "details"}` (`exception_handlers.py:20-29`) and the shared client reads only `message` (`http.client.ts:118-123`). The extractor is therefore mandatory, not optional; without it the server's explanatory strings are replaced by "Request failed".

## 8. Screen designs (**PROPOSED**)

### 8.1 Join — `pages/discussion/join.vue`

- Parse `token` from the route fragment (`#/pages/discussion/join?token=...`). Missing/empty token → inline invalid-link state; never call the API.
- **Auth guard:** because `pages/discussion/join` is registered in `PROTECTED_ROUTES`, `checkInitialH5Route()` redirects an unauthenticated visitor to login with a `returnUrl` and returns them to the link afterward (`auth.middleware.ts:23-41, 88-121`; `login.vue:30-34, 85-87`). Without that registration the guard would not fire and the user would hit a raw 401/403.
- On load: `POST /discussions/join` with the token. Idempotent by server design, so re-opening the link is harmless.
- States: **joining**, **joined**, **invalid/deleted link** (404), **not authenticated** (handled by the guard), **account disabled**, **offline/network failure** with retry.
- Deliberately **no registration/status UI** — joining a discussion is not registering for an activity.
- **Token handling order (locked):** join first → strip the token from the address bar with `history.replaceState` (do not mutate `location.hash`, which would trigger uni navigation) → `uni.navigateTo` to the room with `activityId` and `roomId` (the room needs IDs, never the token). The server link itself remains valid until hard delete (accepted MVP limitation).

### 8.2 Discussion room — `pages/discussion/room.vue`

- Header: activity title (from existing activity API if available) and a neutral "Activity discussion" label. No participation-status chip.
- **Pinned notice strip:** when history returns a `pin` with a non-null `sequence`, show a compact pinned-notice line above the chat. Tapping it scrolls to that notice in the message list. Full notice banner/history is M5.
- **Message list:** ascending by `sequence`; ordinary chat vs. `kind: 'notice'` visually distinct (e.g. accent border + "Official notice" badge). `president_post` is set for **every** message sent by a manager, including `kind: 'text'` (`activity_chat.py:176`), so it renders a "President" badge on those messages too. Author and time are required by the spec — see §13 for the display-name decision. Empty state: "No messages yet. Start the conversation."
- **Composer:** text area with a 4000-char counter, primary Send. On Send: create/reuse the message's UUID, show an inline **pending** bubble immediately, call `sendMessage`; on success replace pending with the canonical message (dedupe by `client_message_id`); on failure mark the bubble **failed** with Retry that reuses the same UUID. Disable double-submit while in flight.
- **Catch-up on entry (locked):** `getHistory(0, 50)` returns the *oldest* 50 messages (`activity_chat.py:215-218`), and there is no backward cursor. On entry (and when returning to the foreground), drain forward pages: repeatedly fetch `after_sequence = last loaded sequence` while `messages.length === limit`, with a bounded iteration cap and a yield between pages, then begin the steady-state poll from the true head. This is "incremental catch-up", not "load older".
- **Live updates:** on `ready`, and on each `chat.message.created` / `chat.announcement.published` hint, call history with `after_sequence = highest rendered sequence` and merge. A hint may arrive before the HTTP send acknowledgement, so reconciliation is unconditional. Fixed-interval polling is only a reconnect/fallback mechanism, not the primary delivery path.
- **Read ack:** `PUT /read-state` with the highest sequence **actually displayed** to the user (not merely loaded), throttled to at most once per poll tick when new messages appeared, plus once on unmount. Avoid acking unseen messages.

### 8.3 President controls (**PROPOSED**)

- **Activity detail:** a "Discussion" section with "Share announcement link" (calls `GET .../announcement-link`, copies `announcement_line` and shows the `url` for pasting into the Activity Announcement post via the existing writing feature — UC-02) and, on 503, a "Retry setup" action calling `POST .../recover`.
- **In the room:** authority is discovered once via `getAnnouncementLink()` (§4.4). On 200, show "Publish notice", "Pin"/"Unpin" and "Delete group"; on 403, show none. Never probe with publish/delete/recover.
- **Delete:** confirmation dialog must use the exact approved text. On success (204), navigate away, clear local and stored room state, and invalidate cached membership. The link will fail afterwards; there is no restore and no auto-recreate.
- Notice publishing is manual only. No scheduling UI.

### 8.4 Student re-entry (**PROPOSED**, owner confirmation requested)

v0.4 `BR-GRP-02.4` and `FR-CHAT-01` require returning members to re-enter from the activity page or activities list. On `modules/student/pages/activity-detail.vue`, add a conditional "Discussion" entry: call `getHistory(activityId)` as a harmless read probe; show "Open discussion" on 200, hide on 404. This leaks no group existence to non-members (they only see the link through the announcement post). If the owner prefers to defer this, it must be an explicit decision, not silence.

## 9. Data flows (**PROPOSED**)

1. **Join:** fragment token → auth guard → `joinDiscussion(token)` → `replaceState` to strip token → `navigateTo` room with `{activityId, roomId}` → open room.
2. **Catch-up/reconnect:** drain forward pages from `after_sequence=0` to the head → render sorted/deduped list → poll with `after_sequence` → append new items → throttled read ack of highest displayed sequence. UC-08 ("missed messages without duplicates") is satisfied by the cursor + dedupe, not by a socket.
3. **Send/retry:** intent UUID (restored from storage if reloaded) → optimistic pending bubble → `sendMessage` → replace with canonical record on 201/200; on network failure/5xx keep bubble and UUID → Retry replays it. A 409 (key reused with different content) is surfaced as an error, not auto-retried.
4. **Notice/pin:** manager publishes with `kind: 'notice'` → optional `pinNotice(sequence)` → re-fetch updates the pinned strip. `unpinNotice()` sends `{sequence: null}`; the notice stays in history.
5. **Delete:** exact confirmation → `deleteGroup` → 204 → clear local and stored state and leave the room. A send racing deletion either committed before erasure or returns 404; the UI treats 404 as "discussion no longer available".

## 10. Error and UI-state matrix (**PROPOSED**)

| Status | Meaning (actual endpoints) | UI |
|---|---|---|
| 200 / 201 | Send success (replay / first commit) | Replace pending with canonical message |
| 204 | Group deleted | Leave room, clear state |
| 403 | Not an organization manager | Hide manager affordances; show "no permission" |
| 404 | Non-member, invalid/deleted link, missing notice, or recovery of an unprovisioned/deleted room (`activity_chat.py:98`, `activity_chat.py:132,142,155`) | Unavailable state; never a blank chat |
| 409 | Idempotency key reused with different content (`activity_chat.py:186`) | Error, do not auto-retry |
| 422 | Invalid request, bad delete confirmation, cursor exceeds room history (`activity_chat.py:34-35, 137-138`, `activity_chat.py:262-263`) | Show server text; block the action |
| 429 | Message limit reached (`activity_chat.py:190`) | Show server text; short fixed cooldown — this is a raw `HTTPException`, so there is **no** `Retry-After` header |
| 503 | Pending provisioning, token-digest mismatch, non-HTTPS `FRONTEND_BASE_URL`, or DB failure (`activity_chat.py:90, 94, 97, 33`) | Unavailable banner + Retry; president also gets Recover |
| Network / 0 | Offline | Failed-send bubble with Retry; keep the UUID |

There is **no 400** produced by the M1 discussion routes; validation failures are normalized to 422 by `DiscussionRoute`. All server strings are shown verbatim via the §7 extractor. Never branch on message text; branch on status and `kind` / `president_post` only.

## 11. Polling and timers (**PROPOSED**)

- On entry/foreground: bounded forward drain loop (§8.2) to reach the head of history.
- Steady state: a WebSocket with a fresh 60-second ticket per connection. Hello frame `{room, token}` immediately on open; wait for `ready`; 5-second hello timeout; reconnect with backoff and a history reconciliation after every close. `chat.room.deleted` closes the UI and stops reconnecting.
- Throttle read-state acks as described in §8.2.
- Clear socket, ready timer and reconnect timer on unmount. No service-worker sync or countdowns.

## 12. Testing strategy (**PROPOSED**)

- **Unit/contract (no backend required):** `discussion.api.test.mjs` with fixtures for send 201/200, cursor paging, dedupe/sort, pin/unpin, join, and the full error matrix (including the `detail` extractor); mapper tests for malformed payloads; a pure `dedupeAndSort(messages)` test; an idempotency test asserting Retry replays the same UUID; a reload-restoration test for pending sends.
- **Composable tests:** mocked polling harness asserting (a) catch-up drains to the head, (b) new messages append once, (c) replayed messages do not duplicate, (d) timers stop on unmount, (e) read ack is monotonic and uses displayed-only sequences.
- **Page/state tests:** join states (missing token, 404, unauthenticated guard, success), exact delete-confirmation text, failed-send → retry, manager-affordance probe 200 vs 403.
- **Integration (live backend branch required):** UC-02, UC-03, UC-04, UC-06, UC-07, UC-08, UC-09, UC-11, UC-12 end-to-end with two authorized accounts. This is a separate gate; it cannot be claimed from mock tests.
- **Not claimed:** browser E2E, load/latency benchmarks, multi-worker fanout, production rollout.

## 13. Decisions locked in this revision and owner decisions still open

**Locked in this revision (PROPOSED, resolved by review):**

- Page placement: join + room under `pages/discussion/`; both registered in `pages.json`; join also in `APP_ROUTES` / `PROTECTED_ROUTES` (§6, §7, §8.1).
- Error extraction: frontend `message → detail → error → fallback` extractor adopted; backend-envelope change rejected as unnecessary (§7).
- Manager authority probe: `getAnnouncementLink()` read-only GET; 403 hides all manager affordances (§4.4, §8.3).
- Idempotency key persistence: per-room `uni.setStorage` of pending sends, restored on load (§7).
- Initial catch-up: bounded forward drain from `after_sequence=0`, then 5 s poll; read ack on highest *displayed* sequence (§8.2, §11).

**Owner decisions still OPEN:**

- **OPEN-1 — Author display name (blocking for message-list design).** `ChatMessage` has only `sender_id` and `president_post` (`chat.py:58-59`), while v0.4 FR-CHAT-01 requires showing author and time. Preferred: backend enriches messages with an author display name. Alternative: per-author calls to the writing-profile endpoint, with the caveat that it is incomplete for link-only joiners because participants lists are registration-based and membership deliberately is not. Decide before implementing the list.
- **OPEN-2 — M1 vs M5 notice UI.** The handoff defers "banner/notice-history UI" to M5 while v0.4 FR-NOTICE-01 wants a banner in the MVP. Confirm this milestone delivers only the pinned-notice strip + notice styling.
- **OPEN-3 — Reconnect delay / ack cadence.** A ~3 s reconnect backoff and throttled read acks are proposed defaults; confirm or set from observed staging behavior. Not measured values.
- **OPEN-4 — Student re-entry entry point (§8.4).** Confirm adding "Open discussion" to the student activity detail, or explicitly defer it; v0.4 requires it.
- **OPEN-5 — FR-PRES-01 member count.** No backend endpoint exposes it; confirm explicit deferral for this milestone.

## 14. Verification and handoff (**PROPOSED**)

Before this client milestone can be called done: node:test suite green; type-check clean; mock-driven scenarios for UC-02/03/04/06/07/08/09/11/12 recorded; a live two-account exchange and a live-event reconnect verified against the backend branch; and the same PROPOSED / IMPLEMENTED / TESTED / VERIFIED labels applied in the client milestone report. Mock-only contract tests do not prove the socket flow. Remaining gates (owner review, study, teach-back, explicit acceptance) stay open. No push, deploy, publish, Notion edit or external task completion is part of this work.

## 15. Self-review checklist (done)

- No TBD/TODO placeholders; open items are explicit OPEN-n decisions, and previously open items resolved by review are recorded as locked.
- Contract table, field lists, status matrix and file paths are consistent with repository code and with §6–§9.
- Scope remains a single implementation-plan-sized milestone; M5 notice UI, realtime, AI, moderation, registration reads and deployment remain out.
- Ambiguities found in review (auth guard, authority probe, error body, idempotency across reload, catch-up direction, author name, member count) are either resolved or explicitly listed as OPEN.
