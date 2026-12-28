# M4b live DM Draft reply screenshots

Captured from the live H5 app (`VITE_CHAT_DATA_SOURCE=api`) against the real four-repository stack:
`campusly-messaging` + `CAMS` + `campusly-ai-engine` production compose + `cams-h5`, using live
OpenCode Go `deepseek-v4.1-flash` replies.

- Synthetic test accounts: **Parvati** (group leader) and **Krishna Roy** (student).
- Synthetic group/activity: **Campus Tech Meetup 2026** (`Campus Tech Club`).
- Viewport: 430 × 932 CSS px (captured at 2×, then downscaled to 430px wide and 192-color quantized to keep repository size low).
- Webpushr prompt/bell was hidden for clarity; it is not part of the chat UX.

## Screens

1. `01-inbox.png` — live inbox with the **Campus Tech Meetup 2026** group and the leader's DM with **Krishna Roy**.
2. `02-dm-room-draft-reply.png` — DM room for a group leader; inline **Draft reply** action on the latest incoming student message.
3. `03-dm-unanswered-note.png` — `unanswered` Draft reply outcome showing the non-blocking note banner without pre-filling a conflicting answer.
4. `04-dm-save-prompt.png` — after the leader sends a manual answer, the **Save this answer to a group's knowledge?** prompt appears.
5. `05-dm-save-to-knowledge-sheet.png` — save sheet with target group, editable topic, optional linked activity, answer preview, and save action.
6. `06-dm-saved-toast.png` — saved confirmation toast after `source_kind='manual'` knowledge is persisted through M2 `POST .../knowledge`.
7. `07-dm-draft-answer-prefill.png` — grounded Draft reply from a saved knowledge item, with the removable source banner and composer prefill.
