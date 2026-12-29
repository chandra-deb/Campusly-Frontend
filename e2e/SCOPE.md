# Campusly UI audit — scope

## Current phase: traditional business UI only

Targets the real local four-repo stack (`cams-h5`, `CAMS`, `campusly-messaging`, `campusly-ai-engine`), exercising only **traditional CRUD/UI business flows** in the Campusly H5 app. The authoritative use-case inventory is [`cases.manifest.json`](cases.manifest.json); route coverage is enforced by `runner/coverage.js`.

### In scope

- App entry redirect and student sign-in (`pages/index/index`, `modules/auth/pages/login`) as session prerequisites.
- Student flows: Me/profile, home dashboard, activity browse/detail/registration (instant, application, priority, waitlist, team, walk-in), participants, leaderboard, progress, attendance entry/confirmation/scan, student Special Check QR.
- Shared review flow: `modules/shared/pages/activity-registrations`.
- Volunteer flows: attendance shift QR/manual attendance/end shift, Special Check start/scan/manual mark.
- President flows: dashboard/priority window controls, create/manage/publish activity, sessions/roles/attendance windows, volunteer assignment, roster/export/block-from-roster, student lookup, session stats, registrations/team review/history, blocks, Special Checks (window/import/mark), org team/acting presidents/audit.
- Traditional writing flows: Campus Writing feed, post detail/comments/reports/moderation, public profiles/collections, My Writing, My Collections/editor, activity reflections.

### Excluded routes (explicitly listed in `cases.manifest.json`)

| Route | Reason |
| --- | --- |
| `modules/auth/pages/register` | Account-utility screen (student registration) |
| `modules/auth/pages/verify-email` | Account-utility screen (email verification) |
| `modules/auth/pages/forgot-password` | Account-utility screen (password recovery) |
| `modules/auth/pages/reset-password` | Account-utility screen (password reset) |
| `modules/chat/pages/inbox` | Messaging/chat inbox, personal assistant and DMs |
| `modules/chat/pages/room` | Chat room including personal/group assistant flows |
| `modules/chat/pages/group-info` | Group info and group-assistant settings |
| `modules/chat/pages/create-group` | Messaging group creation |
| `modules/chat/pages/join` | Messaging group join/invite flow |
| `modules/chat/pages/scheduled` | Scheduled messaging |

### Excluded features (even when linked from an in-scope page)

- **Personal assistant** and **Group assistant** (AI-assistant features under `modules/chat/**`).
- **Messaging**: inbox, DMs, groups, group info, create/join group, scheduled messages, official notices, and any messaging/chat cards or shortcuts embedded in Me, activity detail, create-activity or president activity detail.
- **Account utility screens**: register, verify email, forgot password, reset password. Login is the only auth screen in scope.
- **AI-assisted activity group creation** side effect from Create Activity (activity creation is audited only for traditional activity fields).

Messaging and AI features can be added later as separate tagged scope/cases without changing the pipeline.

## Product-bug-only rule

This audit reports product bugs only. Do **not** modify or fix product UI code or product repositories (`cams-h5` app source, `CAMS`, `campusly-messaging`, `campusly-ai-engine`) while operating this harness. Changes stay inside `cams-h5/e2e/**` (pipeline, manifest, cases, docs, artifacts).

## Statuses

- `implemented` — a matching `cases/**/*.case.js` file exists and is discovered/run by the pipeline.
- `planned` — inventoried in `cases.manifest.json`, to be implemented later without pipeline changes.
