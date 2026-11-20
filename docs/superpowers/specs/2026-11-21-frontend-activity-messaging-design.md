# Activity Messaging — Frontend (H5) Client Milestone Design

**Date:** 2026-11-21
**Status:** Design drafted for user review; no implementation authorized by this document
**Path:** Architectural (brainstorming skill)
**Repo:** `cams-h5` (uni-app Vue 3 / H5). Backend docs were read only; nothing in `~/Projects/CAMS` was modified.

## Status legend

This document deliberately separates claims. Every statement below is tagged with one of:

- **PROPOSED** — a design decision or recommendation in this document; not yet built.
- **IMPLEMENTED** — present in the backend repository per its own record / code (read-only inspection).
- **TESTED** — the backend reports automated evidence for it (not re-run by this frontend work).
- **VERIFIED** — observed directly in this frontend repo during this design.
- **OPEN** — needs an owner decision before implementation.

No performance measurements, latency figures or benchmarks are claimed here. None were run.

## 1. Goal

Design the **client milestone** for activity messaging in the H5 app: the screens, data layer and client-side behavior that the backend M1 deliberately left out. The backend's own record states:

> "Browser navigation from a shared link, pending/failed-send presentation, notice banners and the mobile discussion screen belong to the client milestone." — `CAMS/docs/engineering/M1_IMPLEMENTATION.md:7` (**IMPLEMENTED** = the statement exists; the client work is **PROPOSED** here)

Success, in the product owner's words (v0.4 spec §1): a student finds the discussion through the link in the Activity Announcement post and can read/send immediately; joined students share one conversation; the president can publish and pin notices and hard-delete the group; the room keeps working when future AI/automation is off or failing.

## 2. Source of truth and authority order

1. Backend repository code (read-only): `app/api/endpoints/activity_chat.py`, `app/services/activity_chat.py`, `app/models/chat.py`.
2. Approved business spec `Campusly_Activity_Messaging_Business_Spec_DRAFT_v0.4.md` and Accepted ADR-0024 in `CAMS/docs/`.
3. `CAMS/docs/engineering/M1_HANDOFF.md` and `M1_IMPLEMENTATION.md` for scope and evidence.

Repository code takes precedence over document assumptions. Where this document proposes something, it says so.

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

**Critical route coupling:** the share URL is generated as `{FRONTEND_BASE_URL}/#/pages/discussion/join?token={token}` (`activity_chat.py:98`). The frontend page path and fragment parameter are therefore fixed, not chosen by us.

The exact delete confirmation text (must match byte-for-byte):

> Permanently delete this group, its membership and all message history? The activity and its registration and attendance records will stay intact. This cannot be undone.

## 4. Locked decisions — do not reopen

Inherited from v0.4 / ADR-0024 / the handoff. These are constraints on this design, not new decisions:

1. One primary room per activity; provisioning happens only on president activity creation. Republish, link-open and session creation never provision. Failure leaves the activity usable with an explicit **"Discussion temporarily unavailable"** state; recovery is idempotent.
2. **Membership is link-join only.** Messaging must never read registration, waitlist or participation-status state. Joining creates no registration record. No participation badges, status labels or status mapping anywhere in messaging UI.
3. No member removal, blocking, suspension, moderation, message edit, per-message delete, read-only state or archived state. Only Exists / Deleted.
4. President-only management flows through one `require_organization_manager(activity_id)` capability on the backend. The frontend must not invent or scatter role logic; it displays management affordances only where the server grants them (i.e. the manager endpoints succeed). Extra organizers are out of scope.
5. No realtime in M1: Redis fanout / Go WebSocket gateway is M2+. Clients recover missed messages from history using `after_sequence`.
6. Client supplies a UUID `client_message_id` for every send; replay returns the canonical message rather than a duplicate.
7. Notices and pin state exist in the M1 **API**; the rich notice banner / notice-history UI is explicitly **M5** in the handoff. Do not build M5 UI in this milestone.

## 5. Scope of this client milestone (**PROPOSED**)

**In:** join-by-link page and states; discussion room page (history, cursor pagination, polling, composer with pending/failed/retry, read-state ack, notice vs. chat presentation, pinned notice state as returned by API); president announcement-link share text and idempotent recovery affordance; notice publish / pin / unpin; hard-delete with exact confirmation; data layer (models, mappers, API client) and node:test coverage.

**Out:** Go/Redis realtime and WebSocket client; AI assistant; scheduled notices; member lists/removal/moderation; message edit/delete; DMs; per-session rooms; rich notice banner and notice-history UI (M5); registration or participation-status integration; backend changes; deployment/publish/Notion.

## 6. Approach decision (**PROPOSED**)

Three approaches were considered:

1. Embed discussion UI into existing `activity-detail.vue` / `president-activity-detail.vue`.
2. **Dedicated join page + dedicated discussion page in a new `modules/discussion/` feature area, with a small president extension in existing pages.** (recommended)
3. One generic cross-role chat component reused everywhere.

**Recommendation: Approach 2.** Approach 1 would bloat pages that are already large and mix read-only activity info with a real-time-ish conversation. Approach 3 over-abstracts a single room type and hides role-specific affordances. Approach 2 keeps the join entry point standalone (it must be reachable from a bare link, with no activity context), gives the room its own lifecycle for polling/timers, and matches this repo's established feature-module pattern (`modules/writing`, `modules/volunteer`).

The join page **must** be a top-level page in `pages.json` because the backend URL is a fragment route: `pages/discussion/join`. The room page is `modules/discussion/pages/room` (or `pages/discussion/room` if kept together with join — see **OPEN-1**).

## 7. Data layer design (**PROPOSED**)

Follow the repo's defensive-mapper pattern (see `src/app/data/models/writing/`, `src/app/data/api/writing/posts.ts`, `src/app/data/api/special-checks.api.ts`).

| File | Responsibility |
|---|---|
| `src/app/data/models/discussion.models.ts` | Interfaces + defensive mappers for `DiscussionMessage`, `DiscussionHistory`, `ChatPinAction`, `JoinResult`, `AnnouncementLink`, `DiscussionError`. Mappers reject malformed payloads rather than trusting them. Keep server strings verbatim for display. |
| `src/app/data/api/discussion.api.ts` | Typed wrappers over `request()` from `http.client.ts`: `getAnnouncementLink`, `recoverDiscussion`, `joinDiscussion`, `sendMessage`, `getHistory`, `acknowledgeRead`, `pinNotice`, `unpinNotice`, `deleteGroup`. |
| `src/app/data/api/discussion.api.test.mjs` | node:test contract tests with fixtures for 201/200 send, cursor paging, pin/unpin, join, and every error status. |
| `src/app/core/constants/api.constants.ts` | add `DISCUSSION_ENDPOINTS` for all eight routes. |

Design rules:

- **Idempotency key:** generate one `crypto.randomUUID()` per *user send intent*, held for the lifetime of that message in the composer (not regenerated on retry). This is what makes UC-12 work — a retry replays the same key.
- **Status codes:** `request<T>()` currently discards `statusCode`. Treating both 201 and 200 as success is sufficient for the UI (both return the canonical message), so no client change is strictly required. If tests need to assert first-commit vs. replay, extend `request()` minimally to optionally expose status — do not fork the HTTP layer.
- **Ordering/dedupe:** sort loaded messages by `sequence` ascending; dedupe by both `sequence` and `client_message_id`. Never use client timestamps for order.
- **Error extraction (see OPEN-2):** discussion endpoints raise FastAPI `HTTPException`, whose body is `{"detail": "..."}`, while `http.client.ts` reads only the `message` field and otherwise falls back to "Request failed". A discussion-specific error mapper must read `message`, then `detail`, then `error`, then a status-based fallback — so the server's explanatory strings are actually shown.

## 8. Screen designs (**PROPOSED**)

### 8.1 Join — `pages/discussion/join.vue`

- Parse `token` from the route fragment (`#/pages/discussion/join?token=...`). Missing/empty token → inline invalid-link state; never call the API.
- Auth guard: unauthenticated visitors are routed through the existing login flow and returned to the link afterward. Disabled-account failures render the unavailable state, not a spinner.
- On load: `POST /discussions/join` with the token. Idempotent by server design, so re-opening the link is harmless.
- States: **joining**, **joined** (navigate to the room with `activityId` + `roomId`), **invalid/deleted link** (404: "This discussion is unavailable"), **not authenticated**, **account disabled**, **offline/network failure** with retry.
- Deliberately **no registration/status UI**, no "join the activity" CTA — joining a discussion is not registering for an activity.
- Withdraw the token from the address bar after a successful join where practical, so it is not casually copied from a screenshot; the server link itself remains valid until hard delete (accepted MVP limitation).

### 8.2 Discussion room — `modules/discussion/pages/room.vue`

- Header: activity title (from existing activity API if available) and a neutral "Activity discussion" label. No participation-status chip.
- **Pinned notice strip:** when history returns a `pin` with a non-null `sequence`, show a compact pinned notice line above the chat (the M1 slice of the notice feature; the full banner/history is M5). Tapping it scrolls to that notice in the message list.
- **Message list:** ascending by `sequence`; ordinary chat vs. `kind: 'notice'` visually distinct (e.g. accent border/badge "Official notice"); `president_post` may add attribution. Author and time are required by the spec — see **OPEN-3** for the missing display name. Empty state: "No messages yet. Start the conversation."
- **Composer:** text area with a 4000-char counter, primary Send. On Send: create/reuse the message's UUID, show an inline **pending** bubble immediately, call `sendMessage`; on success replace pending with the canonical message (dedupe by `client_message_id`); on failure mark the bubble **failed** with a Retry action that reuses the same UUID. Disable double-submit while in flight.
- **Load older / reconnect:** initial `getHistory(after_sequence: 0, limit: 50)`. Poll while the page is visible: on each tick request `after_sequence = last seen sequence` and append new messages; stop on unmount or when the app goes background. Pull-to-refresh triggers the same incremental fetch. No full reload that would re-create local pending bubbles.
- **Read ack:** after messages are displayed, `PUT /read-state` with the highest visible sequence (monotonic on the server). Throttle acks; do not ack on every poll tick if nothing new arrived.
- **503 "Discussion temporarily unavailable":** if history/send returns 503, show a non-blocking unavailable banner with a **Retry** action (president may need `/recover`; ordinary members just retry). Do not render a broken chat.

### 8.3 President controls (**PROPOSED**)

- **Activity detail:** a "Discussion" section with "Share announcement link" (calls `GET .../announcement-link`, copies `announcement_line` and shows the `url` for pasting into the Activity Announcement post via the existing writing feature) and, on 503, a "Retry setup" action calling `POST .../recover`.
- **In the room:** for managers, "Publish notice", "Pin"/"Unpin", and "Delete group". These affordances are shown only after the manager-only endpoints confirm authority; no client-side president-role check is invented.
- **Delete:** confirmation dialog must use the exact approved text. On success (204), navigate away and invalidate cached room/membership state. The link will fail afterwards; there is no restore and no auto-recreate.
- Notice publishing is manual only. No scheduling UI.

## 9. Data flows (**PROPOSED**)

1. **Join:** fragment token → auth guard → `joinDiscussion(token)` → store `{activityId, roomId}` in navigation params → open room.
2. **History/reconnect:** `getHistory(0, 50)` → render sorted/deduped list → set cursor to max sequence → poll with `after_sequence` → append new items → throttled read ack. UC-08 ("missed messages without duplicates") is satisfied by the cursor + dedupe, not by a socket.
3. **Send/retry:** intent UUID → optimistic pending bubble → `sendMessage` → replace with canonical record on 201/200; on network failure/5xx keep bubble and UUID → Retry replays it. A 409 (key reused with different content) is surfaced as an error, not auto-retried.
4. **Notice/pin:** manager publishes with `kind: 'notice'` → optional `pinNotice(sequence)` → history re-fetch updates the pinned strip. `unpinNotice()` sends `{sequence: null}`; the notice stays in history.
5. **Delete:** exact confirmation → `deleteGroup` → 204 → clear local state and leave the room. Racing a send either committed before erasure or returns 404; the UI treats 404 as "discussion no longer available".

## 10. Error and UI-state matrix (**PROPOSED**)

| Status | Meaning (backend) | UI |
|---|---|---|
| 200 / 201 | Send success (first / replay) | Replace pending with canonical message |
| 204 | Group deleted | Leave room, clear state |
| 400 / 422 | Invalid request (bad body, missing confirmation, invalid request) | Show server text; block the action |
| 403 | Not an organization manager | Hide/withdraw manager affordances; show "no permission" |
| 404 | Non-member, invalid/deleted link, missing notice | Unavailable state; never a blank chat |
| 409 | Idempotency key reused with different content | Error, do not auto-retry |
| 429 | Message limit reached | Show limit message; briefly disable composer |
| 503 | "Discussion temporarily unavailable" (pending provisioning / DB) | Unavailable banner + Retry; president also gets Recover |
| Network / 0 | Offline | Failed-send bubble with Retry; keep the UUID |

All server strings are shown verbatim via the **OPEN-2** extractor. Never branch on message text; branch on status and the `status`/`kind`/`president_post` fields only.

## 11. Polling and timers (**PROPOSED**)

- Poll history every **~5 s** while the room page is visible; stop on unmount/background. This is a starting default, not a measured optimum.
- Throttle read-state acks (e.g. at most one per poll tick when new messages arrived, plus on unmount).
- Clear all timers/interval handles on unmount. No countdowns are needed in M1 (no rotating QR here).
- No WebSocket, no push, no service-worker background sync in this milestone.

## 12. Testing strategy (**PROPOSED**)

- **Unit/contract (no backend required):** `discussion.api.test.mjs` with fixtures for send 201/200, cursor paging, dedupe, pin/unpin, join, and the full error matrix; mapper tests for malformed payloads; a pure `dedupeAndSort(messages)` test; an idempotency-key reuse test that asserts Retry replays the same UUID.
- **Composable tests:** a mocked polling harness asserting (a) new messages append once, (b) replayed messages do not duplicate, (c) timers stop on unmount, (d) read ack is monotonic.
- **Page/state tests:** join states (missing token, 404, unauthenticated, success), delete confirmation text equality, failed-send → retry path.
- **Integration (requires a live backend instance):** UC-03, UC-04, UC-08, UC-09, UC-11, UC-12 end-to-end with two authorized accounts. This is a separate gate; it cannot be claimed from mock tests.
- **Not claimed:** browser E2E, load/latency benchmarks, multi-worker fanout, production rollout.

## 13. Open questions — owner decisions needed before implementation

- **OPEN-1 — Page placement.** Keep join + room both under `pages/discussion/` (matching the hard-coded backend URL) versus `pages/discussion/join` + `modules/discussion/pages/room`. Recommendation: keep both under `pages/discussion/` for a cohesive, unambiguous navigation target.
- **OPEN-2 — Error body mismatch.** Backend discussion errors use FastAPI `{"detail": ...}`, but the shared `http.client.ts` reads only `message`. Decide: (a) frontend discussion-specific extractor reading `message` → `detail` → fallback (recommended, no backend change), or (b) ask backend to raise CAMS-envelope exceptions. This must be resolved before error-state work.
- **OPEN-3 — Author display name.** `ChatMessage` has `sender_id` and `president_post` but no author name, while v0.4 FR-CHAT-01 requires showing author and time. Decide: resolve names via existing student/participant APIs, or ask backend to enrich messages. This blocks the message-list design.
- **OPEN-4 — M1 vs M5 notice UI.** Handoff lists "banner/notice-history UI" as M5, while v0.4 FR-NOTICE-01 wants a banner in the MVP. Confirm that this milestone delivers only the pinned-notice strip + notice styling, deferring the full banner/history to M5.
- **OPEN-5 — Poll interval / ack cadence.** 5 s / throttled ack is a proposed default. Confirm, or set from observed staging behavior. Not a measured value.

## 14. Verification and handoff (**PROPOSED**)

Before this client milestone can be called done: node:test suite green; type-check clean; mock-driven acceptance scenarios for UC-03/04/08/09/11/12 recorded; a live two-account exchange verified against the backend branch; and the same PROPOSED / IMPLEMENTED / TESTED / VERIFIED labels applied in the client milestone report. Remaining gates (owner review, study, teach-back, explicit acceptance) stay open. No push, deploy, publish, Notion edit or external task completion is part of this work.

## 15. Self-review checklist (done)

- No TBD/TODO placeholders; open items are explicit OPEN-n decisions.
- No contradiction between the contract table, screens and flows; the M1/M5 notice boundary is called out in §4, §5 and OPEN-4.
- Scope is a single implementation plan sized milestone, with integration and M5 work separated.
- Ambiguous choices (page placement, error mapping, author name, polling) are surfaced as decisions rather than silently assumed.
