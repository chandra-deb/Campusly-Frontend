# Campusly UI audit harness

Repeatable Playwright UI audit for the traditional Campusly H5 flows against the real local 4-repo stack (`cams-h5`, `CAMS`, `campusly-messaging`, `campusly-ai-engine`). It reports product bugs only and never modifies product UI code.

## Run the full audit

```bash
cd /home/chandra/Projects/cams-h5/e2e
bash scripts/ci/run.sh
```

One command performs the complete fresh-boot pipeline:

1. Stops any previously running Campusly/CAMS demo containers and a stale H5 dev server on port 5173.
2. Boots the real full local stack via `campusly-ai-engine/.local/demo-deploy/up.sh` (Core, Messaging, AI engine). No mock/dummy stack.
3. Starts H5 on `127.0.0.1:5173` (`npm run dev:h5 -- --host 127.0.0.1 --port 5173 --strictPort`).
4. Resets and seeds deterministic demo data via `reset-demo.sh --reset --mode now`.
5. Health-checks H5 `5173`, Core `8001`, AI `8095` and Messaging `28094`.
6. Starts Xvfb and launches **headed system Chrome** (`/usr/bin/google-chrome`) via Playwright. The whole browser window is recorded continuously by ffmpeg `x11grab` into crash-safe 5-minute segments (no time cap; supports runs longer than 20 minutes), then concatenated into `raw-window.mp4`.
7. Auto-discovers `cases/**/*.case.js` and runs them serially. A failing case does not stop the run: each case is marked `PASS`, `FAIL` or `BLOCKED` with evidence.
8. Writes `results.json`, `case-index.csv`, `report.html`, per-case screenshots and failure traces.

Artifacts land in `e2e/artifacts/runs/<run-id>/`:

- `raw-window.mp4` — single continuous raw recording of the browser window
- `results.json` — machine-readable results, wall-clock start/end, video start/end ms, repo SHAs/branches
- `case-index.csv` — per-case status + wall-clock/video timestamp jump table
- `report.html` — summary table with links to video timestamps, screenshots and traces
- `screenshots/`, `traces/`, `logs/` (`runner.log`, `stack-up.log`, `seed.log`, `h5-dev.log`, `xvfb.log`, `ffmpeg.log`)

Run artifacts and videos stay gitignored. For easy viewing of a recorded run, copy its final `raw-window.mp4` to the gitignored `e2e/.local/videos/<run-id>.mp4`; never commit videos, screenshots or traces.

## Verify a run

```bash
cd /home/chandra/Projects/cams-h5/e2e
bash scripts/ci/verify-run.sh                 # latest run
bash scripts/ci/verify-run.sh <run-id|run-dir> # specific run
node runner/coverage.js
```

`verify-run.sh` exits 0 only if:

- `raw-window.mp4` exists, is playable (fully decodes with ffmpeg, duration > 0), and covers the full case timeline;
- `results.json`, `report.html` and `case-index.csv` exist and are consistent with each other;
- every manifest case is marked `implemented` and has exactly one verdict in `results.json` in manifest order (PASS, FAIL and BLOCKED are all accepted — product bugs may fail);
- every case has wall-clock start/end timestamps, video timestamps within the recording, non-overlapping order, and evidence (PASS screenshot; FAIL screenshot + trace + error; BLOCKED reason);
- `logs/` exists for inspection;
- manifest coverage passes (`node runner/coverage.js`).

`runner/coverage.js` checks that every non-excluded route in `../src/pages.json` is mapped to at least one case in `cases.manifest.json` (or explicitly excluded with a reason), that manifest cases are well-formed, and that discovered `*.case.js` files match manifest `implemented` cases.

## Adding a new use case (no pipeline changes)

A new case requires **only** a case file and its manifest row. Never edit the runner, reporter, recorder or CI scripts to add a case.

1. Add a row to `e2e/cases.manifest.json` under `cases`:
   ```json
   {
     "id": "area.use-case-name",
     "title": "Human-readable use case title",
     "role": "student",
     "route": "modules/student/pages/example",
     "steps": ["Open the page", "Check the expected UI"],
     "expected": "What the user must see",
     "priority": "P1",
     "tags": ["ui", "student", "example"],
     "dependsOn": [],
     "status": "implemented"
   }
   ```
   Use `status: "planned"` for inventory-only rows and `status: "implemented"` when the case file exists. `route` must be a non-excluded route from `../src/pages.json`; if the route is intentionally out of scope, add it to `exclusions` with a reason instead.
2. Copy `e2e/templates/case.js` to `e2e/cases/<area>/<name>.case.js` and edit `id`, `title`, `role`, `route`, `tags`, `order`, `dependsOn`, `description` and `run`. Keep `route` identical to the manifest row.
3. Validate manifest/case consistency and route coverage:
   ```bash
   cd /home/chandra/Projects/cams-h5/e2e
   npm run case:validate
   node runner/coverage.js
   ```
4. Run the new case from a fresh boot (or `--no-boot` while iterating):
   ```bash
   bash scripts/ci/run.sh --only area.use-case-name
   ```
   Run the whole suite and verify the recorded run:
   ```bash
   bash scripts/ci/run.sh
   bash scripts/ci/verify-run.sh
   ```

If a new page is added to `src/pages.json`, `node runner/coverage.js` fails until it is covered by a manifest case or listed in `exclusions`.

## Implemented cases

All 232 manifest rows are `implemented` and backed by auto-discovered `cases/**/*.case.js` files covering the full in-scope traditional-UI inventory. The 133-case baseline full audit run plus the Task 1, Task 2 and Task 3 targeted behavioral expansion runs are recorded in `AUDIT-REPORT.md`.

## Options

- `--only <id[,id...]>` — run selected case(s) only (fresh boot still happens unless `--no-boot`)
- `--no-boot` — reuse already-running stack + H5 (faster local iteration)
- `--strict` — exit non-zero when any case is `FAIL` or `BLOCKED`
- `--run-id <id>` — custom run folder name

## Scope

See [SCOPE.md](SCOPE.md). Current phase is **traditional business UI only**: messaging/chat/AI-assistant features and account-utility screens are explicitly excluded.
