# Activity discussion — H5 client integration

Wires the app to the implemented activity-discussion API. The contract source of
truth is the backend code (`app/api/endpoints/activity_chat.py`,
`app/services/activity_chat.py`) and its front-end integration guide.

## Entry points

- **Invitation link:** `https://<frontend>/#/pages/discussion/join?token=<token>`.
  The token is read from the fragment, redeemed with `POST /discussions/join`,
  then the room opens. This is the only way a new member joins.
- **Returning student:** the "Activity discussion" card on `activity-detail`.
- **President:** the "Discussion" button on `president-activity-detail` loads
  `GET .../announcement-link`, redeems its token and opens the room with
  `manage=1`, which enables notice, pin and delete controls.

Both pages are in `PROTECTED_ROUTES`, so the existing auth guard handles deep
links and returns the visitor to the link after login.

## Layout

| Path | Role |
|---|---|
| `src/app/data/api/discussion.api.ts` | typed HTTP calls, snake_case bodies, subscription ticket, WS URL |
| `src/app/data/models/discussion.models.ts` | defensive mappers, live-event parsing, URL token parsing, merge/dedupe |
| `src/app/data/models/discussion-error.ts` | surfaces backend `{"detail": ...}` errors (the shared client only reads `message`) |
| `src/app/core/constants/discussion.constants.ts` | exact delete text, limits, storage keys |
| `src/modules/discussion/composables/use-discussion-room.ts` | history drain, idempotent send/retry, cursor persistence, live socket + reconnect |
| `src/modules/discussion/components/discussion-message.vue` | message bubble |

## Behavior notes

- Server sequences are the only ordering key. History is drained forward with
  `after_sequence` until a short page is returned; live events only trigger a
  reconciliation fetch, never render message text themselves.
- A send generates one UUID per user action and keeps it across retries. The
  optimistic bubble is removed when the canonical 201/200 message arrives;
  dedupe is by canonical id and idempotency key.
- Failed sends persist locally with their UUID and body so a reload can retry
  the same action rather than creating a duplicate.
- Highest rendered sequence and read cursor are persisted per activity.
- The socket opens with the short-lived subscription ticket in the first frame,
  waits for `ready`, requests a new ticket on each reconnect, and reconciles
  history after every close. `chat.room.deleted` stops reconnecting and clears
  local room state.
- The API does not include author display names. Messages are labelled `You`,
  `President` (from `president_post`) or `Member` rather than inventing names.

## Out of scope here

M5 notice banner/history, member lists, moderation, AI, scheduled notices,
multi-room optimization and any registration/status information.
