# Chat + group assistant UX screenshots

Captured from the H5 build in headless Chrome at **390 × 844, deviceScaleFactor 2**.
All data is mock data; no backend is required.

Run:

```sh
npm run dev:h5
```

Open `http://localhost:5173/#/modules/chat/pages/inbox` (or the Vite URL printed
in the terminal). Switch roles from the Messages header role chip or from
**Me → Groups & group assistant → Switch role**.

The single mock/API switch is
`src/modules/chat/data/chat.config.ts` (`CHAT_DATA_SOURCE`).

## Screens

| Screen | File |
|---|---|
| Inbox as student | `screenshots/inbox-student.png` |
| Inbox as leader (question banner) | `screenshots/inbox-leader.png` |
| Inbox as president | `screenshots/inbox-president.png` |
| Inbox search empty state | `screenshots/inbox-no-results.png` |
| Role preview sheet | `screenshots/role-switch-sheet.png` |
| Me page messaging card | `screenshots/me-messaging-card.png` |
| Me page role sheet | `screenshots/me-role-sheet.png` |
| Group room | `screenshots/room-code-sprint.png` |
| Answer from activity page | `screenshots/room-laptop-answer.png` |
| Passed on | `screenshots/room-java-passed-on.png` |
| Already with organizers | `screenshots/room-java-already.png` |
| Leader question alert | `screenshots/room-leader-alert.png` |
| Assistant paused | `screenshots/room-assistant-paused.png` |
| Jump to latest | `screenshots/room-jump-latest.png` |
| Assistant typing | `screenshots/assistant-typing.png` |
| Mention picker | `screenshots/mention-picker.png` |
| Mention highlight + answer | `screenshots/mention-highlight-answer.png` |
| Voice recording | `screenshots/voice-recording.png` |
| Voice transcript inserted | `screenshots/voice-transcript.png` |
| Which activity? | `screenshots/outcome-choose-activity.png` |
| Quick reply answer | `screenshots/outcome-quick-reply-answer.png` |
| Public details only | `screenshots/outcome-public-only.png` |
| Decline | `screenshots/outcome-decline.png` |
| Closed loop (`Answered by Chandra`) | `screenshots/outcome-closed-loop.png` |
| Later answer cited from leader | `screenshots/outcome-java-answer-from-leader.png` |
| Direct chat | `screenshots/dm-chandra-ayesha.png` |
| Message long-press menu | `screenshots/dm-action-sheet.png` |
| Draft reply in composer | `screenshots/dm-draft-reply.png` |
| Draft reply sent as leader | `screenshots/dm-draft-sent.png` |
| Group info as student | `screenshots/group-info-student.png` |
| Group info members | `screenshots/group-info-student-members.png` |
| Group info as leader | `screenshots/group-info-leader-top.png` |
| Leader panel | `screenshots/group-info-leader-panel.png` |
| What the assistant knows | `screenshots/group-info-knowledge.png` |
| Assistant settings | `screenshots/group-info-assistant-settings.png` |
| Group info as president | `screenshots/group-info-president.png` |
| Invite sheet | `screenshots/invite-sheet.png` |
| Link activities | `screenshots/president-link-activities.png` |
| Debate Cup linked | `screenshots/president-debate-linked.png` |
| President group controls | `screenshots/president-group-controls.png` |
| Member leader menu | `screenshots/member-action-sheet.png` |
| Member now leader | `screenshots/member-now-leader.png` |
| Add leader sheet | `screenshots/add-leader-sheet.png` |
| New group form empty | `screenshots/create-group-empty.png` |
| New group form filled | `screenshots/create-group-filled.png` |
| New group room | `screenshots/new-group-room.png` |
| Invite sheet for new group | `screenshots/new-group-invite-sheet.png` |
| Join preview | `screenshots/join-preview.png` |
| Joined group room | `screenshots/join-preview-joined-room.png` |
| Activity detail group entry | `screenshots/activity-detail-group-entry.png` |
| President activity detail | `screenshots/president-activity-detail.png` |
| President activity group card | `screenshots/president-activity-group-card.png` |
| Create activity group toggle | `screenshots/create-activity-review-toggle.png` |
| Leader paused settings | `screenshots/leader-paused-settings.png` |
| Notification jump highlight | `screenshots/notification-jump-highlight.png` |

## Demo script

1. As **Student**, open **Code Sprint 2026** and use the “Try a question” dock:
   laptop → answer; certificates → not decided; Java → passed on; ask Java again
   → already with organizers; deadline → organizers confirming; Debate Cup →
   public details only; Rahim's registration → decline.
2. In **CESS Members**, ask “What's the venue?” → choose an activity → answer.
3. Switch to **Leader**: open the question banner, answer “Java is fine” in the
   room, see “Answered by Chandra ↓”. Switch back to Student and ask Java again.
4. Long-press Ayesha's DM question → **Draft reply** → edit/send.
5. Group info → leader panel: dismiss questions, remove knowledge, link/unlink
   activities, pause the assistant.
6. As **President**, create a group, open its invite link, and try the activity
   detail “Activity group / Open” card.
7. Create activity → Review: the “Create a group for this activity” toggle is on
   by default.

## Notes

- The mock repository persists state in `uni.setStorageSync` under
  `cams.chat.demo.v4`. Use **Reset demo data** in the role sheet.
- The API adapter is intentionally partial until the messaging + AI endpoints
  exist; leader-panel and Draft-reply methods throw “not connected yet”.
- Screenshots were captured with the Webpushr prompt hidden; it is not part of
  the chat UX.
