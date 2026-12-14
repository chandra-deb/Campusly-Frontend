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

Screens from the current UX are attached to the change summary. The captures in
`screenshots/` are from the first preview pass and still show a few retired
pieces (typing indicator, `Answered by …` closed-loop reply); the flows below
describe the current behavior.

## Demo script

1. As **Student**, open **Code Sprint 2026**. The top activity bar shows the
   activity, its date/venue and your own **Registered** status (only you see it).
2. Tap the activity bar → public facts, key requirements and your private status.
3. Ask “Am I registered?” → a slim “Your status” row points at the activity bar;
   nothing personal is posted in the group.
4. Use the try-a-question dock: laptop → answer from the activity page;
   certificates → not decided; Java → answer from what the leader said;
   deadline → organizers confirming; Debate Cup → public details only;
   Rahim's registration → decline; @Tom … → the assistant stays silent.
5. Ask “Can we submit in Java?” in **CESS Members** → answered from Code Sprint
   2026's knowledge in the same organization, cited as
   `Chandra · 13 Dec · Code Sprint 2026` with no cross-room jump.
6. Ask “What's the venue?” in **CESS Members** → both covered activities are
   answered in one reply. Ask “When do we get certificates?” → which-activity
   chips; tap **Code Sprint 2026** → the pending answer from the other group.
7. Open **Code Sprint Finals**, ask “Where are the finals?” → organizers
   confirming (leader said Sports Hall; the page says Innovation Hall B201).
8. Switch to **Leader**:
   - In the room, **✦ Remembered for assistant · Undo** sits under the leader
     messages that became knowledge. Tap **Undo** to remove one.
   - The leader alert opens the full queue with 1-tap **Reply** (pre-fills the
     composer) and **Dismiss**.
   - Pause the assistant from Group info → the room shows a **Resume** banner;
     resume it there.
   - Group info has **Group** / **Assistant** tabs. The Assistant tab starts with
     **Conflicts**: keep one leader's answer (with an optional clarification) or
     keep the activity page. **What the assistant knows** has + Add, Edit,
     View source and Remove.
   - In a DM, tap **✦ Draft reply** under the latest question; the composer
     banner names the source and **Discard** clears it. Sending a manual answer
     offers “Save this answer to a group's knowledge?”.
9. As **President**, open the same group info: the Group tab keeps invite,
   members and group controls, and the Assistant tab is available with the
   delete/unlink rights.
10. **Tech Team** has no linked activity, so it runs in **Mention only** mode and
    shows the “No activities linked” notice.

## Notes

- The mock repository persists state in `uni.setStorageSync` under
  `cams.chat.demo.v5`. Use **Reset demo data** in the role sheet.
- The API adapter is intentionally partial until the messaging + AI endpoints
  exist; leader-panel and Draft-reply methods throw “not connected yet”.
- Screenshots were captured with the Webpushr prompt hidden; it is not part of
  the chat UX.
