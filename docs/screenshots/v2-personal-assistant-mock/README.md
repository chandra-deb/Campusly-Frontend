# V2 Personal Assistant mock screenshots

Captured from the H5 build in `CHAT_DATA_SOURCE = 'mock'` mode using headless
Brave (Chromium) at a **430px** mobile viewport (2× device scale, `Asia/Shanghai`
timezone), then downscaled to **≤ 430px** wide and compressed to low-quality
WebP (`quality 55–60`) to keep the repository small.

All names, student IDs, emails, activities and proposals are synthetic mock
fixtures; no backend or real user data is used.

## Screens

1. `01-inbox-president.webp` — President inbox with the pinned **Personal
   Assistant** row (`Create, edit & manage activities`). Verified hidden for
   `student` and `leader` roles.
2. `02-dm-starter.webp` — Empty Personal Assistant DM with starter prompt chips
   (*Create a workshop*, *Clone a past activity*, *Today's attendance report*,
   *Assign volunteers for today's session*).
3. `03-proposal-create-r2-diff.webp` — Multi-turn Python Workshop create flow:
   dimmed `Superseded by rev 2` r1 card, r2 `Updated from rev 1` diff box,
   questionnaire preview with options, sessions, and **Create & Publish** /
   **Save as Draft** / **Cancel**.
4. `04-proposal-clone.webp` — Fuzzy clone Proposal Card with **Based on Code
   Sprint 2025** pill and highlighted overridden fields.
5. `05-attendance-report.webp` — Read-only attendance report card with four
   metric tiles and follow-up quick-reply chips.
6. `06-volunteer-disambiguation-bundle.webp` — `Krishna` disambiguation chips,
   followed by the bundled **Volunteer QR** window + volunteers
   (`Name · University ID · Department`) Proposal Card.
7. `07-proposal-executed-and-edges.webp` — Executed **Approved · Published**
   card with `Open Activity` / `Open Group` deep-links plus edge states
   (`Superseded`, `Cancelled`, `Expired`, `Couldn't apply` failed, and
   draft-only with `publish_blockers`). Downscaled to 380px wide to stay under
   the 40 KB per-file cap.

## Headless checks

The final mock walkthrough was driven in headless Chrome/Brave at 430×932 and
390×844 with zero app console errors / uncaught rejections and no horizontal
overflow. It exercised role switching, all starter/reply chips, two-button
approval, Cancel, approval execution + `Open Activity`, side questions leaving
r1 actionable, supersession without reload, volunteer disambiguation, edge
fixtures and the 403 `permission_denied` disabled-button state.
