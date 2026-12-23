# V2 proposal hydrated entities screenshots

Captured from the H5 build in mock chat mode using headless Chromium (Chrome
DevTools Protocol) at a mobile viewport of `390 × 844` (`deviceScaleFactor: 2`,
`Asia/Shanghai` timezone, output `780 × 1688` px).

All names, student IDs, activities, sessions and proposals are synthetic mock
fixtures; no backend or real user data is used.

| Screenshot | What it shows |
| --- | --- |
| `01-volunteer-bundle-hydrated.png` | Live mock flow: `Create an attendance window…` builds the canonical bundled proposal. The card resolves `Code Sprint 2026 · Session 1` and both volunteers (`Rahim Ahmed · STU-2023-0012 · CST`, `Sara Khan · STU-2023-0041 · CST`) from top-level `hydrated_entities`, with canonical ID-only actions. |
| `02-remove-volunteer-hydrated.png` | Canonical `remove_session_volunteer` proposal fixture: the action contains only `{ type, activity_id, session_id, student_id }`; the card resolves `Rahim Ahmed · STU-2023-0012 · CST` and `Code Sprint 2026 · Session 1` from `hydrated_entities`. |

The mock repository and builders now match the frozen wire contract:
`buildPersonalVolunteerBundleProposal` and `buildPersonalRemoveVolunteerProposal`
emit canonical actions plus `hydrated_entities` with `activities`, `sessions`
and `students` arrays.
