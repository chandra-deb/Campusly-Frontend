# Campusly Traditional-UI Audit Report

## Run summary

- **Run ID:** `20261229-124240`
- **Scope:** `traditional-ui` — traditional business UI only (messaging/chat/AI-assistant and account-utility screens excluded).
- **Started:** 2026-12-29T04:44:20.319Z
- **Finished:** 2026-12-29T04:59:42.927Z
- **Execution:** one clean-boot run of the real local Campusly stack via `bash e2e/scripts/ci/run.sh` (with Webpushr disabled in the H5 frontend commit `84e52de`); headed Chrome under Xvfb at 430×932 mobile viewport; ffmpeg `x11grab` continuous recording in 5-minute crash-safe segments concatenated to `raw-window.mp4`; cases ran serially in manifest order; **0 retries within this run**, **0 mock/dummy stack**.
- **Rerun history (Webpushr-disabled verification):** first clean-boot attempt `20261229-121321` produced 116 PASS / 17 FAIL / 0 BLOCKED — the same 15 product findings plus 2 time-of-day harness defects. Both harness defects were fixed in `e2e/` only, then this clean-boot rerun `20261229-124240` produced 118 PASS / 15 FAIL / 0 BLOCKED. **Retry count: 1.** First-attempt artifacts remain at [artifacts/runs/20261229-121321/report.html](artifacts/runs/20261229-121321/report.html).
- **Base URL:** http://127.0.0.1:5173
- **Recording:** [artifacts/runs/20261229-124240/raw-window.mp4](artifacts/runs/20261229-124240/raw-window.mp4) — duration 924.56s, 79.5 MB (83361659 bytes)
- **Machine-readable artifacts:** [report.html](artifacts/runs/20261229-124240/report.html) · [results.json](artifacts/runs/20261229-124240/results.json) · [case-index.csv](artifacts/runs/20261229-124240/case-index.csv) · [logs](artifacts/runs/20261229-124240/logs/)

### Counts

| Total cases | PASS | FAIL | BLOCKED | SKIPPED |
|---:|---:|---:|---:|---:|
| 133 | 118 | 15 | 0 | 0 |

| Role | Cases | PASS | FAIL |
|---|---:|---:|---:|
| none | 5 | 5 | 0 |
| president | 59 | 51 | 8 |
| student | 59 | 52 | 7 |
| volunteer | 10 | 10 | 0 |

| Priority | Cases | PASS | FAIL |
|---|---:|---:|---:|
| P0 | 9 | 9 | 0 |
| P1 | 78 | 68 | 10 |
| P2 | 46 | 41 | 5 |

- **Implemented manifest cases:** 133/133 (all implemented; 0 planned).
- **Route coverage:** 48 routes in `src/pages.json` — 38 covered by cases, 10 explicitly excluded, 0 uncovered.

## Verification

### `node e2e/runner/coverage.js`

```text
Manifest: 133 cases (133 implemented, 0 planned)
Pages.json: 48 routes — 38 covered by cases, 10 explicitly excluded, 0 uncovered
Case files: 133 discovered
Exclusions listed: 10
Coverage OK: every non-excluded route from src/pages.json is mapped to manifest cases.
```

### `bash e2e/scripts/ci/verify-run.sh 20261229-124240`

```text
Verifying run: /home/chandra/Projects/cams-h5/e2e/artifacts/runs/20261229-124240

  OK: results.json exists (128731 bytes)
  OK: report.html exists (72719 bytes)
  OK: case-index.csv exists (44584 bytes)
  OK: raw-window.mp4 exists (83361659 bytes)
  OK: logs directory present (8 files)
  OK: raw-window.mp4 duration 924.560s
  OK: raw-window.mp4 fully decodes with ffmpeg
  OK: results.video matches raw-window.mp4 (924.56s, 83361659 bytes)
  OK: 133 cases: timestamps, video mapping, evidence and statuses checked
  OK: raw-window.mp4 covers the complete case timeline (last case ends at 924051ms)
  OK: all 133 manifest cases are implemented and present in results.json in order
  OK: case-index.csv matches results.json (ids, statuses, timestamps, evidence paths)
  OK: report.html includes all cases and video reference
  OK: results.json, case-index.csv, report.html integrity passed

Manifest coverage check:
  Manifest: 133 cases (133 implemented, 0 planned)
  Pages.json: 48 routes — 38 covered by cases, 10 explicitly excluded, 0 uncovered
  Case files: 133 discovered
  Exclusions listed: 10
  Coverage OK: every non-excluded route from src/pages.json is mapped to manifest cases.
  OK: manifest coverage gate passed

VERIFY OK: /home/chandra/Projects/cams-h5/e2e/artifacts/runs/20261229-124240
```

## Failure summary

All 15 failures below are product findings in the final clean-boot run. No failure is hidden, retried, or waived.

| # | Area | Case ID | Severity guess | Video | Evidence |
|---:|---|---|---|---|---|
| 1 | Student — Activities & Discovery | `student.browse-filters` | Medium-High | [01:33–01:50](artifacts/runs/20261229-124240/raw-window.mp4#t=92.9) | [shot](artifacts/runs/20261229-124240/screenshots/student.browse-filters-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.browse-filters.zip) |
| 2 | Student — Activities & Discovery | `student.activity-register-instant` | Medium | [02:00–02:04](artifacts/runs/20261229-124240/raw-window.mp4#t=120.2) | [shot](artifacts/runs/20261229-124240/screenshots/student.activity-register-instant-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.activity-register-instant.zip) |
| 3 | Student — Activities & Discovery | `student.activity-join-waitlist` | Medium | [02:13–02:21](artifacts/runs/20261229-124240/raw-window.mp4#t=132.8) | [shot](artifacts/runs/20261229-124240/screenshots/student.activity-join-waitlist-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.activity-join-waitlist.zip) |
| 4 | Student — Special Check | `student.special-check-qr-active` | Medium | [04:16–04:19](artifacts/runs/20261229-124240/raw-window.mp4#t=256.1) | [shot](artifacts/runs/20261229-124240/screenshots/student.special-check-qr-active-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.special-check-qr-active.zip) |
| 5 | Student — Writing | `student.my-writing-create-draft` | Medium | [13:56–14:16](artifacts/runs/20261229-124240/raw-window.mp4#t=836.3) | [shot](artifacts/runs/20261229-124240/screenshots/student.my-writing-create-draft-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.my-writing-create-draft.zip) |
| 6 | Student — Writing | `student.writing-collection-create-edit` | High | [14:51–15:04](artifacts/runs/20261229-124240/raw-window.mp4#t=890.7) | [shot](artifacts/runs/20261229-124240/screenshots/student.writing-collection-create-edit-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.writing-collection-create-edit.zip) |
| 7 | Student — Writing | `student.activity-reflections-write` | Low | [15:13–15:24](artifacts/runs/20261229-124240/raw-window.mp4#t=913.1) | [shot](artifacts/runs/20261229-124240/screenshots/student.activity-reflections-write-fail.png) · [trace](artifacts/runs/20261229-124240/traces/student.activity-reflections-write.zip) |
| 8 | President — Attendance & Roster | `president.activity-attendance-controls` | High | [07:44–08:00](artifacts/runs/20261229-124240/raw-window.mp4#t=463.7) | [shot](artifacts/runs/20261229-124240/screenshots/president.activity-attendance-controls-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.activity-attendance-controls.zip) |
| 9 | President — Attendance & Roster | `president.session-create-window` | High | [08:35–08:39](artifacts/runs/20261229-124240/raw-window.mp4#t=514.7) | [shot](artifacts/runs/20261229-124240/screenshots/president.session-create-window-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.session-create-window.zip) |
| 10 | President — Attendance & Roster | `president.view-attendance-roster` | Medium | [08:51–08:58](artifacts/runs/20261229-124240/raw-window.mp4#t=530.8) | [shot](artifacts/runs/20261229-124240/screenshots/president.view-attendance-roster-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.view-attendance-roster.zip) |
| 11 | President — Registrations & Org Team | `president.review-individual-application` | High | [09:41–09:51](artifacts/runs/20261229-124240/raw-window.mp4#t=581.2) | [shot](artifacts/runs/20261229-124240/screenshots/president.review-individual-application-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.review-individual-application.zip) |
| 12 | President — Registrations & Org Team | `president.org-team-remove-member` | High | [11:51–11:59](artifacts/runs/20261229-124240/raw-window.mp4#t=710.5) | [shot](artifacts/runs/20261229-124240/screenshots/president.org-team-remove-member-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.org-team-remove-member.zip) |
| 13 | President — Blocks | `president.block-from-roster` | High | [09:02–09:19](artifacts/runs/20261229-124240/raw-window.mp4#t=541.7) | [shot](artifacts/runs/20261229-124240/screenshots/president.block-from-roster-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.block-from-roster.zip) |
| 14 | President — Special Check | `president.special-check-import-list` | High | [11:15–11:18](artifacts/runs/20261229-124240/raw-window.mp4#t=674.5) | [shot](artifacts/runs/20261229-124240/screenshots/president.special-check-import-list-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.special-check-import-list.zip) |
| 15 | President — Special Check | `president.special-check-bulk-mark` | Medium-Low | [11:23–11:29](artifacts/runs/20261229-124240/raw-window.mp4#t=682.7) | [shot](artifacts/runs/20261229-124240/screenshots/president.special-check-bulk-mark-fail.png) · [trace](artifacts/runs/20261229-124240/traces/president.special-check-bulk-mark.zip) |

## Failures by area

### Student — Activities & Discovery

#### `student.browse-filters` — Student filters activities by date, type and organization

- **Severity guess:** Medium-High
- **Expected:** The Ongoing date bucket lists the seeded ACTIVE ‘AI & Python Bootcamp’; date/type/organization chips filter the visible list.
- **Actual:** With Ongoing selected (and CESS/All type filters), the list is empty and shows ‘No activities in this view.’ Activity discovery only fetches PUBLISHED and COMPLETED statuses, so ACTIVE ongoing activities are never discoverable.
- **Video timestamp:** [01:33–01:50](artifacts/runs/20261229-124240/raw-window.mp4#t=92.9)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.browse-filters-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.browse-filters.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** Log in as student (202383000002), open Activities, select Ongoing (optionally filter organization CESS). The seeded ACTIVE bootcamp does not appear; GET /api/activities?status=ACTIVE returns it.
- **Recorded assertion/error:** `waitForAny timed out (AI & Python Bootcamp) for ["AI & Python Bootcamp"]; tail="Upcoming`

#### `student.activity-register-instant` — Student registers for an instant-registration activity

- **Severity guess:** Medium
- **Expected:** After tapping Register Now, the activity detail immediately shows Registered status with a Withdraw action; backend reports user_state REGISTERED and can_withdraw=true.
- **Actual:** Registration succeeds and the confirmation message appears, but the Withdraw action is absent until a full page reload. Backend already reports REGISTERED/can_withdraw=true immediately.
- **Video timestamp:** [02:00–02:04](artifacts/runs/20261229-124240/raw-window.mp4#t=120.2)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.activity-register-instant-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.activity-register-instant.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As an unregistered student open an instant-registration activity, tap Register Now, inspect the registration status card without reloading; reloading reveals Withdraw.
- **Recorded assertion/error:** `expect(received).toEqual(expected) // deep equality`

#### `student.activity-join-waitlist` — Student joins and leaves a full activity waitlist

- **Severity guess:** Medium
- **Expected:** Joining a full activity waitlist shows waitlist position/status and immediately offers Leave Waitlist; leaving asks for confirmation and removes the entry.
- **Actual:** Waitlisted status and position show, but Leave Waitlist is not available until a full page reload. After reload the leave confirmation and withdrawal work, and backend position/state updates.
- **Video timestamp:** [02:13–02:21](artifacts/runs/20261229-124240/raw-window.mp4#t=132.8)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.activity-join-waitlist-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.activity-join-waitlist.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** Open a full waitlist-enabled activity as student, tap Join Waitlist, inspect available actions without reloading.
- **Recorded assertion/error:** `expect(received).toEqual(expected) // deep equality`

### Student — Special Check

#### `student.special-check-qr-active` — Student displays the rotating Special Check QR

- **Severity guess:** Medium
- **Expected:** With the Special Check window open, the QR page shows the signed-in student’s name (Arjun), University ID 202383000002, rotating QR, countdown and instructions.
- **Actual:** The QR, countdown and instructions render, but the identity block displays placeholder values ‘Student’ and ‘University ID Unknown ID’ after direct navigation/full reload. The page never hydrates the auth profile (no /auth/me request during the page session).
- **Video timestamp:** [04:16–04:19](artifacts/runs/20261229-124240/raw-window.mp4#t=256.1)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.special-check-qr-active-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.special-check-qr-active.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As student 202383000002 with Special Check open, navigate directly/reload #/modules/student/pages/special-check-qr?activityId=2 and inspect the identity block.
- **Recorded assertion/error:** `expect(received).toContain(expected) // indexOf`

### Student — Writing

#### `student.my-writing-create-draft` — Student creates and saves a writing draft

- **Severity guess:** Medium
- **Expected:** Closing a dirty composer and choosing Save draft saves a private draft, refreshes My Writing Drafts, and lets the draft reopen with its body intact.
- **Actual:** Saving through the leave sheet closes the composer and persists the draft, but only emits close (no saved/list invalidation), so the My Writing list remains stale and the newly saved draft is not shown until manual refresh/reload; the case times out waiting for the draft card.
- **Video timestamp:** [13:56–14:16](artifacts/runs/20261229-124240/raw-window.mp4#t=836.3)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.my-writing-create-draft-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.my-writing-create-draft.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As student open My Writing → Create post, type a draft body, close the composer, choose Save draft; observe the Drafts list without refreshing.
- **Recorded assertion/error:** `waitForAny timed out (Audit UI draft AUD-my881t3z-um2r — ) for ["Audit UI draft AUD-my881t3z-um2r — "]; tail="rative learning. This synthetic audit reflection describes campus life, engineering bootcamps, attendance, and collaborative learning. This synthetic `

#### `student.writing-collection-create-edit` — Student creates and saves collection details

- **Severity guess:** High
- **Expected:** Create collection editor shows a visible/editable Collection name input; empty-name validation blocks save; valid name/description saves and edits with unsaved-change guard.
- **Actual:** The #collection-name input resolves to a hidden zero-height inner input (uni-input wrapper collapses it on the mobile H5 viewport), so users cannot focus/type a collection name and the editor flow is blocked.
- **Video timestamp:** [14:51–15:04](artifacts/runs/20261229-124240/raw-window.mp4#t=890.7)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.writing-collection-create-edit-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.writing-collection-create-edit.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As student open My collections → Create collection; the Collection name field is not visible/usable and Playwright times out waiting for the input.
- **Recorded assertion/error:** `locator.waitFor: Timeout 10000ms exceeded.`

#### `student.activity-reflections-write` — Eligible attendee writes a reflection for an activity

- **Severity guess:** Low
- **Expected:** Write a reflection opens the composer pre-linked to AI & Python Bootcamp with a chip showing the activity title; publishing creates a reflection in the list/API.
- **Actual:** The composer is pre-linked and publishing succeeds (activity post appears in API), but the selected activity chip renders raw fallback text ‘Activity 2’ instead of ‘AI & Python Bootcamp’ because new-post metadata has no activity titles.
- **Video timestamp:** [15:13–15:24](artifacts/runs/20261229-124240/raw-window.mp4#t=913.1)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/student.activity-reflections-write-fail.png), [trace](artifacts/runs/20261229-124240/traces/student.activity-reflections-write.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As eligible attendee (Lakshmi, 202383000004) open the bootcamp Reflections page, tap Write a reflection, inspect the preselected activity chip before publishing.
- **Recorded assertion/error:** `expect(received).toEqual(expected) // deep equality`

### President — Attendance & Roster

#### `president.activity-attendance-controls` — President controls attendance windows from Manage Activity

- **Severity guess:** High
- **Expected:** Starting attendance from Manage Activity creates an active window and immediately switches controls to Open attendance, +10 min and End; extend/end actions update server state.
- **Actual:** Backend creates an active window, but the page continues to show ‘Start attendance’ and the live session card until the 30-second clock timer ticks; the UI never shows Open attendance within the test window, so extend/open/end controls are unreachable.
- **Video timestamp:** [07:44–08:00](artifacts/runs/20261229-124240/raw-window.mp4#t=463.7)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.activity-attendance-controls-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.activity-attendance-controls.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As president open Manage Activity for the live bootcamp session with no windows, tap Start attendance, and inspect controls immediately (under 30s); the button remains Start attendance.
- **Recorded assertion/error:** `waitForAny timed out (Open attendance) for ["Open attendance"]; tail="sion`

#### `president.session-create-window` — President creates a live or scheduled attendance window

- **Severity guess:** High
- **Expected:** Adding a 15-minute Start now attendance window creates an active window listed as Live/Active with Extend, Show QR and Delete actions.
- **Actual:** The backend window is created and active, but the newly created row is rendered as Scheduled and the active controls/status label do not appear because the session-detail clock ref is not refreshed until the 30-second timer fires.
- **Video timestamp:** [08:35–08:39](artifacts/runs/20261229-124240/raw-window.mp4#t=514.7)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.session-create-window-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.session-create-window.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As president open Session Details for the live session, Add window, choose 15 min and Start window; inspect the row immediately without waiting 30s.
- **Recorded assertion/error:** `expect(received).toMatch(expected)`

#### `president.view-attendance-roster` — President views the attendance roster and searches students

- **Severity guess:** Medium
- **Expected:** Attendance roster initially shows registered students with attendance badges/counts and supports search and attendance filters.
- **Actual:** Roster opens with the Full filter active and shows an empty list with ‘0 of 20’ even though 20 students are registered; switching to All reveals all 20 and the rest of the roster/search/filter flow works.
- **Video timestamp:** [08:51–08:58](artifacts/runs/20261229-124240/raw-window.mp4#t=530.8)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.view-attendance-roster-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.view-attendance-roster.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As president open the roster for AI & Python Bootcamp; observe the initial Full filter empty state before selecting All.
- **Recorded assertion/error:** `expect(received).toEqual(expected) // deep equality`

### President — Registrations & Org Team

#### `president.review-individual-application` — President reviews and approves or rejects an application

- **Severity guess:** High
- **Expected:** Reject opens a clickable confirmation modal above the application review sheet; Cancel works; Approve updates the registration to REGISTERED.
- **Actual:** Reject opens the expected confirmation modal in the DOM, but uni.showModal is layered underneath the open up-popup review sheet, so its buttons cannot be clicked. The test records the layering issue and uses a JS click to cancel; Approve then completes and backend status becomes REGISTERED.
- **Video timestamp:** [09:41–09:51](artifacts/runs/20261229-124240/raw-window.mp4#t=581.2)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.review-individual-application-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.review-individual-application.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** Open a pending application review sheet, tap Reject, and try to click the confirmation modal buttons.
- **Recorded assertion/error:** `expect(received).toEqual(expected) // deep equality`

#### `president.org-team-remove-member` — President removes an org team member

- **Severity guess:** High
- **Expected:** Removing an org team member shows a clickable confirmation modal above the member sheet and removes them from list and backend.
- **Actual:** The Remove member? confirmation modal is rendered underneath the open Org Team sheet (z-index), so its Confirm button cannot be clicked. Forced JS click confirms removal works and backend/list refresh, but normal UI interaction is blocked.
- **Video timestamp:** [11:51–11:59](artifacts/runs/20261229-124240/raw-window.mp4#t=710.5)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.org-team-remove-member-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.org-team-remove-member.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As president open Org Team, open a member sheet, tap Remove Member, and try to confirm in the modal.
- **Recorded assertion/error:** `expect(received).toEqual(expected) // deep equality`

### President — Blocks

#### `president.block-from-roster` — President starts blocking non-attendees from the roster

- **Severity guess:** High
- **Expected:** Roster Block… → Both hands off pre-selected non-attendees to Block students and shows the ‘Who should be blocked?’ pre-selected review step.
- **Actual:** Choosing Both navigates to Block students with no activity selected and no pre-selected students; the page shows activity picker guidance, ‘Pick at least one activity’ and Next. Handoff fails for the ACTIVE activity because block-create only accepts PUBLISHED/COMPLETED activities.
- **Video timestamp:** [09:02–09:19](artifacts/runs/20261229-124240/raw-window.mp4#t=541.7)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.block-from-roster-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.block-from-roster.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** As president open the roster for the ACTIVE bootcamp, tap Block… and choose Both; observe the Block students page instead of the pre-selected student review.
- **Recorded assertion/error:** `waitForAny timed out (Who should be blocked?) for ["Who should be blocked?"]; tail="um2r`

### President — Special Check

#### `president.special-check-import-list` — President imports a student list for Special Checks

- **Severity guess:** High
- **Expected:** Uploading a valid CSV with 2 data rows detects columns and shows 2 IDs/imported rows (Ganesh and Lakshmi) with score/attendance stats.
- **Actual:** The imported list shows only 1 ID/1 imported (Lakshmi); the first data row (Ganesh, score 85) is dropped because the file reader returns rows after the header and buildImportRows skips index 0.
- **Video timestamp:** [11:15–11:18](artifacts/runs/20261229-124240/raw-window.mp4#t=674.5)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.special-check-import-list-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.special-check-import-list.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** Open Special Check → Import list, upload a CSV with header ‘Student ID,Student Name,Score’ followed by Ganesh and Lakshmi rows; stats show 1 imported and Ganesh is absent.
- **Recorded assertion/error:** `expect(received).toContain(expected) // indexOf`

#### `president.special-check-bulk-mark` — President bulk-marks filtered import candidates

- **Severity guess:** Medium-Low
- **Expected:** After filtering candidates to one student, Mark all confirms the count, marks the student and reports ‘1/1 processed’ in the result sheet.
- **Actual:** Backend mark persists for Vishnu, but the result sheet shows ‘1/0 processed’ (processed=1 against a candidate count refreshed to 0) although it reports ‘1 marked’.
- **Video timestamp:** [11:23–11:29](artifacts/runs/20261229-124240/raw-window.mp4#t=682.7)
- **Evidence:** [screenshot](artifacts/runs/20261229-124240/screenshots/president.special-check-bulk-mark-fail.png), [trace](artifacts/runs/20261229-124240/traces/president.special-check-bulk-mark.zip), [results.json](artifacts/runs/20261229-124240/results.json)
- **Reproduction notes:** Import a candidate list, filter Score 60+, tap Mark all, confirm; inspect the progress copy in the result sheet after the post-mark refresh.
- **Recorded assertion/error:** `expect(received).toBe(expected) // Object.is equality`

## Flaky / infrastructure failures

- **None in the final run `20261229-124240`.** All 133 cases completed with a verdict (0 BLOCKED, 0 SKIPPED); there were 0 retries within this run and it used one fresh full-stack boot with continuous recording.
- **Harness-only failures in preceding attempt `20261229-121321` (retry count: 1), kept for transparency:** (1) `president.manage-activity-sessions` failed because the e2e fixture used a UTC `session_date` while the browser used `Asia/Shanghai` (the fixture date crossed local midnight); first-failure evidence: [screenshot](artifacts/runs/20261229-121321/screenshots/president.manage-activity-sessions-fail.png), [trace](artifacts/runs/20261229-121321/traces/president.manage-activity-sessions.zip). Fixed in `e2e/lib/fixtures.js` and the date-picker helper in the case. (2) `president.activity-registration-settings` failed because the assertion `/30|15/` accidentally matched the date text “30”; first-failure evidence: [screenshot](artifacts/runs/20261229-121321/screenshots/president.activity-registration-settings-fail.png), [trace](artifacts/runs/20261229-121321/traces/president.activity-registration-settings.zip). Fixed in the case to assert refreshed input values (`30`/`15`). Neither was a product UI failure.
- The 15 failures in the final run are deterministic product-behavior findings reproduced in the clean-boot run and are listed above with screenshots and traces.
- Environment/infrastructure health gate passed for H5 5173, Core 8001, AI 8095 and Messaging 28094; `raw-window.mp4` fully decodes and covers the entire case timeline (verified by `verify-run.sh`).

## Scope & exclusions

- Scope document: [SCOPE.md](SCOPE.md); harness documentation: [README.md](README.md); manifest: [cases.manifest.json](cases.manifest.json).
- Excluded routes (10): account utilities `register`, `verify-email`, `forgot-password`, `reset-password`; chat/messaging surfaces `inbox`, `room`, `group-info`, `create-group`, `join`, `scheduled`.
- No product UI source files were modified by the audit. Only `e2e/` harness/case files were added or updated (plus the pre-existing seed compatibility fix in `campusly-ai-engine/scripts/seed_demo.py`).

## Task 1 targeted behavioral expansion run

A 38-case targeted run was recorded from a fresh boot after adding 37 Task 1 behavioral cases and deepening `president.manage-team-registrations`. The full 133-case suite was not rerun in this phase; the 20261229-124240 full-suite report above remains the latest full run.

- **Run ID:** `task1-20261229-141503`
- **Execution:** one clean-boot targeted run of the real local stack; headed Chrome under Xvfb at 430×932; continuous video recording; 38 selected cases in manifest order.
- **Counts:** **36 PASS / 2 FAIL / 0 BLOCKED / 0 SKIPPED** (38 total).
- **Video to watch:** `e2e/.local/videos/task1-20261229-141503.mp4` (gitignored; copy of `raw-window.mp4`, ~5:00).
- **Artifacts:** [artifacts/runs/task1-20261229-141503/report.html](artifacts/runs/task1-20261229-141503/report.html) · `results.json` · `case-index.csv` · `raw-window.mp4` · `logs/`.
- **Retry history:** first recorded attempt `task1-20261229-140754` produced 35 PASS / 3 FAIL / 0 BLOCKED. Its third failure, `president.team-manager-reason-validation`, was a harness timing race (the submit-enabled assertion ran before Vue flushed the textarea input). The wait was fixed in `e2e/lib/team-ui.js` only; the first-attempt artifacts remain at `artifacts/runs/task1-20261229-140754/report.html`. The clean-boot rerun `task1-20261229-141503` produced 36 PASS / 2 FAIL / 0 BLOCKED; **retry count: 1**.

### Task 1 product findings

| # | Case ID | Video | Evidence | Finding |
|---:|---|---|---|---|
| 1 | `auth.protected-president-routes-anonymous` | [00:18–00:33](artifacts/runs/task1-20261229-141503/raw-window.mp4#t=18.8) | [screenshot](artifacts/runs/task1-20261229-141503/screenshots/auth.protected-president-routes-anonymous-fail.png) · [trace](artifacts/runs/task1-20261229-141503/traces/auth.protected-president-routes-anonymous.zip) | **Signed-out management deep links lose their return URL.** Direct anonymous visits to president dashboard, shared president context, org team, roster and registrations initially redirect to login, but the page's own president-org bootstrap also runs, bounces to `/modules/student/pages/me` with “You don't have management access”, and the final login URL records `returnUrl=/modules/student/pages/me` instead of the requested path and query. The Special Check route is unaffected. |
| 2 | `president.shared-review-invited-reviewer-reject` | [02:19–02:30](artifacts/runs/task1-20261229-141503/raw-window.mp4#t=139.1) | [screenshot](artifacts/runs/task1-20261229-141503/screenshots/president.shared-review-invited-reviewer-reject-fail.png) · [trace](artifacts/runs/task1-20261229-141503/traces/president.shared-review-invited-reviewer-reject.zip) | **Invited reviewer Reject confirmation modal is covered by the review sheet** (same z-index layering defect as `president.review-individual-application`). The confirmation modal renders underneath the open up-popup review sheet, so normal Playwright clicks cannot reach its confirm button. Forced DOM confirmation does persist REJECTED in the backend, but the UI path is blocked. |

### Task 1 coverage added

- Route guards for anonymous/student/volunteer direct URLs, denied Special Check pages and President Manage-tab visibility.
- Acting-president and delegated Event Ops member permission matrices (allowed areas plus 403/read-only denials).
- Non-president invited reviewer approve/reject on the shared review page and unauthorized student denial.
- Member-invite banner/share preservation, priority registration, priority waitlist, and invalid/rotated/revoked/org-member-only errors with backend state checks.
- Student one-active-role conflict notice, disabled second role and Go to active role navigation.
- Student team waitlist, full-waitlist unavailable state, FIFO promotion, non-leader Leave team, grace-period/under-minimum state and roster repair.
- President team manager add member, remove member, cancel-if-below-minimum policy, replace leader, confirm-waiting capacity block, reinstate team, reason validation, and cancel reason/history.
- Org Team duplicate/president/past-expiry add validation, powers/expiry edit with backend and `/auth/me` checks, and audit history student filter/limit bounds plus UI rendering.

## Task 2 targeted behavioral expansion run

A 24-case targeted run was recorded from a fresh boot after adding 24 Task 2 behavioral cases across attendance windows, QR attendance, Special Check QR/scanner and Special Check import. The full 133-case suite was not rerun in this phase; the 20261229-124240 full-suite report above remains the latest full run, and the Task 1 targeted run below remains unchanged.

- **Run ID:** `task2-20261229-145502`
- **Execution:** one clean-boot targeted run of the real local stack; headed Chrome under Xvfb at 430×932; continuous video recording; 24 selected cases in manifest order.
- **Counts:** **23 PASS / 1 FAIL / 0 BLOCKED / 0 SKIPPED** (24 total).
- **Video to watch:** `e2e/.local/videos/task2-20261229-145502.mp4` (gitignored; copy of `raw-window.mp4`, 200.08s / ~3:20, 15.8 MB).
- **Artifacts:** [artifacts/runs/task2-20261229-145502/report.html](artifacts/runs/task2-20261229-145502/report.html) · `results.json` · `case-index.csv` · `raw-window.mp4` · `logs/` · `screenshots/` · `traces/`.
- **Retry history:** first clean-boot recorded attempt `task2-20261229-145502` produced 23 PASS / 1 FAIL / 0 BLOCKED; **retry count: 0** for the recorded run. The recorded run artifacts above are the first-attempt artifacts. `node e2e/runner/validate.js` and `node e2e/runner/coverage.js` pass; `verify-run.sh` is full-suite-only and reports the 170 unselected manifest rows as missing for any targeted run.

### Task 2 product findings

| # | Case ID | Video | Evidence | Finding |
|---:|---|---|---|---|
| 1 | `president.special-check-import-xlsx` | [02:38–02:46](artifacts/runs/task2-20261229-145502/raw-window.mp4#t=158.4) | [screenshot](artifacts/runs/task2-20261229-145502/screenshots/president.special-check-import-xlsx-fail.png) · [trace](artifacts/runs/task2-20261229-145502/traces/president.special-check-import-xlsx.zip) | **Special Check XLSX import drops the first data row (same root cause as `president.special-check-import-list`).** The real UI accepted an XLSX workbook with headers `Student ID, Student Name, Score` and two data rows (Ganesh 85, Lakshmi 72), detected `ID: Student ID` and `Score: Score`, but displayed `1 IDs`, only Lakshmi and score 72; Ganesh was absent. Expected `2 IDs` with both students and scores, because the workbook has two data rows and the parser already strips the header in `readSpreadsheetFile`, while `buildImportRows` skips index 0 again. CSV and XLSX share the same row-building path. |

- **Expected:** Uploading the XLSX workbook imports both data rows, displays `2 IDs`, and lists Ganesh (85) and Lakshmi (72).
- **Actual:** The UI reports `1 IDs` and lists only Lakshmi (72); the first data row (Ganesh, 85) is dropped.
- **Reproduction notes:** As president open Special Check → Import list for a seeded activity, upload an XLSX with `Student ID, Student Name, Score` header and Ganesh/Lakshmi rows; inspect the import bar, stats and candidate list.
- **Recorded assertion/error:** `expect(received).toContain(expected) // indexOf` — expected substring `"2 IDs"` not found; received import body shows `1 IDs` and only Lakshmi.

### Task 2 coverage added

- **Scheduled attendance windows (Session Details):** Schedule mode future start time + custom 45-minute duration with backend `opens_at`/`closes_at` and Scheduled row checks; invalid durations (0/61) and start-in-past validation with disabled submission; overlapping-window validation against an API-prepared scheduled window.
- **Manage Activity controls:** API-prepared active window renders live controls immediately; +10 min extends backend `closes_at`, Open attendance navigates to volunteer shift, End deactivates the window and restores Start attendance (kept independent of the known stale-clock Start-attendance finding).
- **Attendance end-to-end:** Volunteer shift displays the live QR/window, real volunteer confirmation UI for student check-in, backend progress/scans/status persist and reopened volunteer Recent Check-ins feed shows Arjun.
- **Attendance confirmation edge/error branches:** not-registered error + API 403; standard duplicate reopen + API 409 and `total_scanned` stays 1; not-yet-open and expired windows + API 400; role-not-eligible session restriction + API 403 `ROLE_NOT_ELIGIBLE_FOR_SESSION`; clustered-activity static QR volunteer-required guidance; scanner permission fallback, Retry and Back to Home.
- **Volunteer manual attendance edges:** no-match search empty state and ambiguous multi-result search; walk-in candidate `Walk-in · Audit Walker` role badge, manual mark creating walk-in registration and `Checked in · Audit Walker` feed/API role label, and duplicate Already-marked modal with no second scan.
- **Special Check QR:** countdown ticking and QR pattern rotation across the 30-second interval without reload; live recognition overlay polling after a real API mark while page stays open; closed-window unavailable state and retry recovery after opening the window.
- **Special Check scanner/window:** on-shift scanner closed → open → re-closed polling transitions with no-match search; manual mark duplicate message/backend single mark; open-conflict and stale-close race errors with cancel confirmation.
- **Special Check import:** XLSX workbook import (surfacing the shared first-row-loss bug); manual column remapping including empty ID column error and remapped score filtering; blank/duplicate ID skipping; malformed/empty/decimal score handling and No matches empty state; already-marked detection before/after re-import; unregistered ID display with no Mark/bulk actions.
- **Not feasible without mocking:** per-student attendance-load failure (`failedAttendanceIds` warning) was not forced because it requires inducing a backend failure; no mock stack was used. Camera-based live QR decoding was not exercised because no camera device was available under Xvfb; the real permission fallback/Retry/Back and real QR-token link paths were exercised instead.

## Task 3 targeted behavioral expansion run

A 38-case targeted run was recorded from a fresh boot after adding 38 Task 3 behavioral cases covering Create Activity authoring, activity roles/publishing/session eligibility, registration review/exports, block lifecycle/expiry and deterministic cross-cutting empty/error/time/responsive states. Existing baseline, Task 1 and Task 2 cases were preserved unchanged; the full 133-case baseline suite was not rerun in this phase.

- **Run ID:** `task3-20261229-155440`
- **Execution:** one clean-boot targeted run of the real local stack; headed Chrome under Xvfb at 430×932 (plus in-case 360×800 viewport checks restored afterward); continuous video recording; 38 selected Task 3 cases in manifest/order sequence; **0 mock/dummy stack**.
- **Counts:** **33 PASS / 5 FAIL / 0 BLOCKED / 0 SKIPPED** (38 total).
  - President: 27 cases — 24 PASS / 3 FAIL.
  - Student: 11 cases — 9 PASS / 2 FAIL.
- **Video to watch:** `e2e/.local/videos/task3-20261229-155440.mp4` (gitignored; copy of `raw-window.mp4`, 411.68s / ~6:52, 32,245,452 bytes / 30.8 MB).
- **Artifacts:** [artifacts/runs/task3-20261229-155440/report.html](artifacts/runs/task3-20261229-155440/report.html) · [results.json](artifacts/runs/task3-20261229-155440/results.json) · [case-index.csv](artifacts/runs/task3-20261229-155440/case-index.csv) · `raw-window.mp4` · `logs/` · `screenshots/` · `traces/`.
- **Retry history:** first clean-boot recorded attempt `task3-20261229-153421` produced **21 PASS / 16 FAIL / 0 BLOCKED** (the same 5 product findings below plus 11 harness-only expectation/selector/timing defects). All 11 harness defects were fixed in `e2e/` only; the first-attempt artifacts remain at [artifacts/runs/task3-20261229-153421/report.html](artifacts/runs/task3-20261229-153421/report.html). The clean-boot rerun `task3-20261229-155440` produced **33 PASS / 5 FAIL / 0 BLOCKED**; **retry count: 1**.
- **Validation:** `node e2e/runner/validate.js` passes with 232 discovered cases; `node e2e/runner/coverage.js` reports `Manifest: 232 cases (232 implemented, 0 planned)`, `Pages.json: 48 routes — 38 covered by cases, 10 explicitly excluded, 0 uncovered`, `Case files: 232 discovered`, `Coverage OK`. `raw-window.mp4` fully decodes with `ffmpeg`; `verify-run.sh` remains full-suite-only and reports the 194 unselected rows as missing for a targeted run (same limitation as Task 2).

### Task 3 product findings

| # | Case ID | Video | Evidence | Finding |
|---:|---|---|---|---|
| 1 | `president.unlink-role-confirmation` | [01:48–01:58](artifacts/runs/task3-20261229-155440/raw-window.mp4#t=107.5) | [screenshot](artifacts/runs/task3-20261229-155440/screenshots/president.unlink-role-confirmation-fail.png) · [trace](artifacts/runs/task3-20261229-155440/traces/president.unlink-role-confirmation.zip) | **Unlink role confirmation modal is covered by the open Manage roles sheet (z-index layering).** Tapping Unlink renders the `Unlink role?` modal in the DOM, but its Cancel/Unlink buttons are intercepted by the open up-popup overlay (`u-transition`). Expected: normal Playwright clicks cancel/confirm; actual: click times out at 3s. The modal interaction is isolated here, while `president.unlink-role-backend-cleanup` (PASS) verifies the real unlink endpoint and host/child cleanup. |
| 2 | `president.review-reject-modal-isolated` | [02:35–02:46](artifacts/runs/task3-20261229-155440/raw-window.mp4#t=155.2) | [screenshot](artifacts/runs/task3-20261229-155440/screenshots/president.review-reject-modal-isolated-fail.png) · [trace](artifacts/runs/task3-20261229-155440/traces/president.review-reject-modal-isolated.zip) | **Reject application confirmation modal is covered by the review sheet (known baseline z-index layering, isolated).** The modal renders with `Reject application` and `Reject Parvati's application?`, but its primary button cannot be clicked normally. `student.activity-rejected-state` (PASS) separately verifies the real review-endpoint rejection, persisted review note and student rejected UI state. |
| 3 | `student.activity-rankings-invalid-id` | [04:37–04:45](artifacts/runs/task3-20261229-155440/raw-window.mp4#t=276.8) | [screenshot](artifacts/runs/task3-20261229-155440/screenshots/student.activity-rankings-invalid-id-fail.png) · [trace](artifacts/runs/task3-20261229-155440/traces/student.activity-rankings-invalid-id.zip) | **Leaderboard error state never renders its intended Retry control.** Both missing-id and unknown-id states show the error copy (`Missing or invalid activity ID.` / not-found), but no Retry button appears because the template places the button in `up-empty`'s `#bottom` slot, which is not rendered in H5. Expected: visible Retry that re-runs and keeps the error state; actual: 0 visible Retry controls in both states. Other invalid-id pages with Retry/Try Again (`student.activity-detail-invalid-id`, `student.progress-detail-invalid-id`, `student.activity-participants-invalid-id`) pass. |
| 4 | `president.activity-detail-invalid-id` | [05:41–05:48](artifacts/runs/task3-20261229-155440/raw-window.mp4#t=340.5) | [screenshot](artifacts/runs/task3-20261229-155440/screenshots/president.activity-detail-invalid-id-fail.png) · [trace](artifacts/runs/task3-20261229-155440/traces/president.activity-detail-invalid-id.zip) | **Manage Activity has no error/empty state for missing or non-existent activity IDs.** Missing `activityId` and `activityId=999999` both render the editable shell `Manage activity / Registrations / Attendance roster / Sessions / + Add session` with no explicit error message and no Retry/Try Again/Back affordance. Expected: graceful error/empty state with recovery control. No crash occurs, but the invalid route is not explained or recoverable. |
| 5 | `student.activity-detail-ended` | [06:00–06:06](artifacts/runs/task3-20261229-155440/raw-window.mp4#t=360.2) | [screenshot](artifacts/runs/task3-20261229-155440/screenshots/student.activity-detail-ended-fail.png) · [trace](artifacts/runs/task3-20261229-155440/traces/student.activity-detail-ended.zip) | **Ended individual activity reports `REGISTRATION_CLOSED` from the student detail API.** The UI step shows `Activity Ended` / `Who Joined` correctly (client checks `end_date`), but `GET /activities/{id}/for-student` returns `activity_state: "REGISTRATION_CLOSED"` instead of `ACTIVITY_ENDED` for a warmed non-approval activity with past sessions because the Redis fast path omits the activity-ended branch. Expected: `ACTIVITY_ENDED` with `can_register`/`can_apply` false; actual: `REGISTRATION_CLOSED` (actions false). |

### Task 3 coverage added

- **Create Activity authoring:** priority preferences via UI (approval hides priority controls; select two majors and two academic levels; summary preview; persisted `priority_departments`/`priority_academic_levels`; real publish + student Priority Registration cues); multi-type questionnaire authoring (single_choice, multiple_choice, number, text max-length, required/optional, add/remove option, question removal, reviewer removal/re-add, empty label/options/max-length/min>max validation, summary counts, exact backend `questionnaire_schema`); individual/team capacity + waitlist boundary validation; schedule missing-dates and open-after-close validation with corrected recovery; session form required date/time, start-before-registration-close rejection and missing-registration-close error; student multi-type application validation (number range, optional choices) and typed answer persistence.
- **Activity roles, publishing and session eligibility:** unlink draft role confirmation modal isolated as a finding plus sibling backend detach/parent date/session eligibility cleanup and host/child UI verification; Publish Host only vs Publish Host + all draft roles with backend and UI child statuses; session-actions role eligibility toggles (`applies_to_all_roles` and per-role IDs), last-role guard, restore All roles and session card tag; student sees only the role-eligible Host session on child detail and backend `for-student`.
- **Registration review and exports:** approve with review note via UI + persisted note via student `my-application`; isolated reject modal finding; real rejection endpoint persistence (status + note) and student rejected UI state; attendance CSV Default vs Current filter (`None` filter downloads exactly 4 non-attendee rows with None/0%/0 sessions while Default includes attendees and excludes them); registrations CSV with active Beginner filter state downloads all REGISTERED rows including hidden Advanced student and excludes pending applicants.
- **Block lifecycle and expiry:** UI-created manual block -> student blocked card/reason and disabled registration -> UI unblock -> student registers again with backend checks at each stage; cancel-confirmation paths for single row, selected students and whole batch unblock plus block creation modal cancel; deterministic activity-count expiry via a near-future real registration close and sweep trigger; date expiry via short real expiry fixture with UI/backend/student-state checks.
- **Deterministic cross-cutting states:** missing/invalid IDs for student activity detail, progress detail, rankings, participants, president registrations, roster (redirect), session stats, Special Checks, block create fallback/empty searches, shared review and president Manage Activity; time-boundary states for registration not yet open, registration closed and ended activity using real future/past fixtures; responsive narrow-mobile checks at 360×800 for student activity detail, participants, progress detail, activity browse and president dashboard, create wizard, registrations, attendance roster and blocks (no horizontal overflow; key controls inside viewport).
- **Deferred / not feasible without mocking:** network-failure injection (including `SessionRetryBanner` / retry-on-network-error states) was not forced because it requires intercepting or failing the live backend; offline/time-travel was not used (time boundaries rely on real future/past fixtures and short real expiries); a full accessibility sweep (screen reader, focus order, contrast) is outside this harness; desktop/tablet widths wider than the Xvfb 600px browser window cannot be captured faithfully in the recorded window and were not claimed; team registration export/Current-scope is unavailable in the traditional H5 UI (team manager exposes no export control), so export coverage uses individual registrations and attendance Default/Current scopes.

## Repositories at run time

- `cams_h5`: `development` @ `84e52de` (dirty)
- `CAMS`: `development` @ `a5206f60` (dirty)
- `campusly_messaging`: `development` @ `c84d7e9` (dirty)
- `campusly_ai_engine`: `development` @ `5962b87` (dirty)
