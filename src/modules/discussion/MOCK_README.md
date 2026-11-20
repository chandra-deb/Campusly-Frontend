# Activity discussion — mock UI prototype

This is a **click-through prototype** of the whole discussion experience. It uses
local in-memory data only: no API calls, no backend, no persistence. It exists to
review the UX before wiring the real `discussion.api.ts` client.

## How to open it

Run `npm run dev:h5`, then open the hash route directly:

- `#/pages/discussion/join` — join-by-link entry (the URL the backend generates)
- `#/pages/discussion/room?activityId=42` — room directly
- Open **any activity detail** (student or president) to see the new "Discussion" / "Activity discussion" entry points.

The join and room pages show a dark **MOCK** control bar at the top. Use it to
switch roles and states — no special data setup is needed.

## What you can review

Join page: valid link, invalid link, deleted group, "not ready" (provisioning
503), signed-out (simulated login redirect).

Room page:
- Student vs. president affordances (a manager probe is simulated).
- Chronological message list with ordinary chat, official notices and "President"
  attribution; pinned-notice strip.
- Composer with pending/sending state, a failed-send bubble and a retry that
  reuses the same idempotency key.
- "Simulate missed message" and a 5s polling toggle to review catch-up and
  de-duplication behaviour.
- Read-cursor display.
- Manager tools: publish notice, pin/unpin, hard delete with the exact approved
  confirmation text.
- State chips: normal, 503 unavailable, non-member, empty room.

## Deliberate mock-only deviations

- Routes are registered in `pages.json` and `APP_ROUTES`, but **not** in
  `PROTECTED_ROUTES` yet, so the prototype is reviewable without a login. The
  real integration adds them there so the auth guard handles deep links.
- Author display names are hard-coded in the mock data. The backend message
  payload currently has only `sender_id` and `president_post`; how names are
  resolved is still an owner decision in the design doc.
- Notice rich banner/history (M5), real reads, realtime, AI, registration/status
  information and member counts are intentionally absent.

Nothing here is approved implementation — see
`docs/superpowers/specs/2026-11-21-frontend-activity-messaging-design.md`.
