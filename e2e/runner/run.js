'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium, expect } = require('@playwright/test');
const { discoverCases } = require('./discover');
const H = require('../lib/helpers');
const { generateReport } = require('./report');

const REPOS = {
  cams_h5: '/home/chandra/Projects/cams-h5',
  CAMS: '/home/chandra/Projects/CAMS',
  campusly_messaging: '/home/chandra/Projects/campusly-messaging',
  campusly_ai_engine: '/home/chandra/Projects/campusly-ai-engine',
};

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function gitInfo(dir) {
  try {
    const git = (args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return {
      branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
      sha: git(['rev-parse', '--short', 'HEAD']),
      dirty: git(['status', '--porcelain']).length > 0,
    };
  } catch (err) {
    return { error: err.message };
  }
}

function writeJsonAtomic(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Case timed out after ${ms}ms (${label})`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function main() {
  const onlyArg = argValue('--only');
  const strict = process.argv.includes('--strict');
  const forceHeadless = process.argv.includes('--headless');
  const headed = process.env.E2E_HEADED === '1' && !forceHeadless;
  const runDir = path.resolve(
    process.env.RUN_DIR ||
      path.join(__dirname, '..', 'artifacts', 'runs', new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 15)),
  );
  const runId = path.basename(runDir);
  const recordingStartMs = process.env.RECORD_START_MS ? Number(process.env.RECORD_START_MS) : null;
  const defaultTimeout = Number(process.env.CASE_TIMEOUT_MS || 180000);

  for (const sub of ['screenshots', 'traces']) fs.mkdirSync(path.join(runDir, sub), { recursive: true });

  const { cases: allCases, errors } = discoverCases();
  if (errors.length) {
    console.error('Case discovery/validation errors:\n - ' + errors.join('\n - '));
    process.exit(1);
  }
  let selected = allCases;
  if (onlyArg) {
    const ids = onlyArg.split(',').map((s) => s.trim()).filter(Boolean);
    const known = new Set(allCases.map((c) => c.id));
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length) {
      console.error(`Unknown case id(s) for --only: ${unknown.join(', ')}`);
      process.exit(1);
    }
    selected = allCases.filter((c) => ids.includes(c.id));
  }
  if (!selected.length) {
    console.error('No cases selected. Add cases under e2e/cases/**/*.case.js');
    process.exit(1);
  }

  console.log(`Run: ${runId}`);
  console.log(`Mode: ${headed ? 'headed (Xvfb/Chrome)' : 'headless'}`);
  console.log(`Cases: ${selected.length} (${selected.map((c) => c.id).join(', ')})`);

  const results = {
    schema: 'campusly-ui-audit/1.0',
    runId,
    scope: 'traditional-ui',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    recordingStartMs,
    headed,
    baseUrl: H.BASE,
    accounts: Object.fromEntries(Object.entries(H.ACCOUNTS).map(([role, a]) => [role, a.studentId])),
    repos: Object.fromEntries(Object.entries(REPOS).map(([name, dir]) => [name, gitInfo(dir)])),
    summary: { total: selected.length, passed: 0, failed: 0, blocked: 0, skipped: 0 },
    cases: [],
  };
  const resultsFile = path.join(runDir, 'results.json');
  const saveResults = () => {
    results.summary = {
      total: results.cases.length,
      passed: results.cases.filter((c) => c.status === 'PASS').length,
      failed: results.cases.filter((c) => c.status === 'FAIL').length,
      blocked: results.cases.filter((c) => c.status === 'BLOCKED').length,
      skipped: results.cases.filter((c) => c.status === 'SKIPPED').length,
    };
    writeJsonAtomic(resultsFile, results);
  };
  saveResults();

  const launchArgs = [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--force-color-profile=srgb',
    '--hide-scrollbars',
    '--lang=en-US',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ];
  if (process.env.E2E_OZONE_X11 === '1') launchArgs.push('--ozone-platform=x11');
  if (process.env.CHROME_WINDOW_SIZE) launchArgs.push(`--window-size=${process.env.CHROME_WINDOW_SIZE}`);

  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: !headed,
    args: launchArgs,
  });

  const context = await browser.newContext({
    viewport: { width: 430, height: 932 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    timezoneId: 'Asia/Shanghai',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);

  let consoleErrors = [];
  let pageErrors = [];
  let failedRequests = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500));
  });
  page.on('pageerror', (e) => pageErrors.push(String((e && e.message) || e).slice(0, 500)));
  page.on('requestfailed', (r) => {
    const failure = r.failure();
    failedRequests.push(`${r.method()} ${r.url()} :: ${(failure && failure.errorText) || 'failed'}`.slice(0, 500));
  });

  let currentRole = null;
  async function ensureRole(role) {
    if (role !== 'none' && role === currentRole) return;
    if (role !== 'none') {
      const account = H.ACCOUNTS[role];
      if (!account) throw new Error(`Unknown role "${role}"`);
      if (currentRole) await H.logout(page, context);
      currentRole = null;
      await H.login(page, account.studentId);
      currentRole = role;
    } else if (currentRole) {
      await H.logout(page, context);
      currentRole = 'none';
    } else {
      currentRole = 'none';
    }
  }

  const statusById = new Map();
  const completed = [];
  let fatal = null;

  try {
    for (const c of selected) {
      const blockedBy = c.dependsOn.filter((d) => statusById.has(d) && ['FAIL', 'BLOCKED'].includes(statusById.get(d)));
      if (blockedBy.length) {
        const blockedMs = Date.now();
        const entry = {
          id: c.id,
          title: c.title,
          role: c.role,
          route: c.route,
          tags: c.tags,
          status: 'BLOCKED',
          startedAt: new Date(blockedMs).toISOString(),
          endedAt: new Date(blockedMs).toISOString(),
          durationMs: 0,
          videoStartMs: recordingStartMs ? blockedMs - recordingStartMs : null,
          videoEndMs: recordingStartMs ? blockedMs - recordingStartMs : null,
          error: `Blocked by failed dependency: ${blockedBy.join(', ')}`,
          screenshot: null,
          trace: null,
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
        };
        results.cases.push(entry);
        completed.push(entry);
        statusById.set(c.id, 'BLOCKED');
        saveResults();
        console.log(`BLOCKED  ${c.id}  (${entry.error})`);
        continue;
      }

      console.log(`\nRUN      ${c.id} — ${c.title}`);
      consoleErrors = [];
      pageErrors = [];
      failedRequests = [];
      const startMs = Date.now();
      const entry = {
        id: c.id,
        title: c.title,
        role: c.role,
        route: c.route,
        tags: c.tags,
        status: 'FAIL',
        startedAt: new Date(startMs).toISOString(),
        endedAt: null,
        durationMs: 0,
        videoStartMs: recordingStartMs ? startMs - recordingStartMs : null,
        videoEndMs: null,
        error: null,
        errorStack: null,
        screenshot: null,
        trace: null,
        consoleErrors,
        pageErrors,
        failedRequests,
      };

      let traceStarted = false;
      try {
        await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
        traceStarted = true;
      } catch (err) {
        // Tracing is best-effort; never block the case because of it.
        console.warn(`   [warn] tracing could not start: ${err.message}`);
      }

      const t = {
        page,
        context,
        expect,
        ...H,
        caseDef: c,
        step: async (name, fn) => {
          console.log(`   · ${name}`);
          return fn();
        },
        log: (...args) => console.log('   ', ...args),
      };

      try {
        await withTimeout(
          (async () => {
            await ensureRole(c.role);
            await Promise.resolve(c.run(t));
          })(),
          c.timeoutMs || defaultTimeout,
          c.id,
        );
        entry.status = 'PASS';
        try {
          const shot = path.join(runDir, 'screenshots', `${c.id}.png`);
          await page.screenshot({ path: shot });
          entry.screenshot = path.relative(runDir, shot);
        } catch (err) {
          console.warn(`   [warn] end screenshot failed: ${err.message}`);
        }
        if (traceStarted) {
          await context.tracing.stop().catch(() => {});
          traceStarted = false;
        }
      } catch (err) {
        entry.status = 'FAIL';
        entry.error = (err && err.message) || String(err);
        if (err && err.stack) entry.errorStack = String(err.stack).slice(0, 4000);
        try {
          const shot = path.join(runDir, 'screenshots', `${c.id}-fail.png`);
          await page.screenshot({ path: shot });
          entry.screenshot = path.relative(runDir, shot);
        } catch (_) {
          /* ignore screenshot errors */
        }
        if (traceStarted) {
          try {
            const tracePath = path.join(runDir, 'traces', `${c.id}.zip`);
            await context.tracing.stop({ path: tracePath });
            entry.trace = path.relative(runDir, tracePath);
          } catch (_) {
            await context.tracing.stop().catch(() => {});
          }
          traceStarted = false;
        }
        // Best-effort recovery so one failure does not poison following cases.
        try {
          await page.goto('about:blank', { timeout: 5000 });
        } catch (_) {
          /* ignore */
        }
      }

      const endMs = Date.now();
      entry.durationMs = endMs - startMs;
      entry.endedAt = new Date(endMs).toISOString();
      entry.videoEndMs = recordingStartMs ? endMs - recordingStartMs : null;
      entry.consoleErrors = [...consoleErrors];
      entry.pageErrors = [...pageErrors];
      entry.failedRequests = [...failedRequests];
      results.cases.push(entry);
      completed.push(entry);
      statusById.set(c.id, entry.status);
      saveResults();
      const secs = (entry.durationMs / 1000).toFixed(1);
      console.log(`${entry.status.padEnd(8)} ${c.id}  (${secs}s)${entry.error ? ` — ${entry.error}` : ''}`);
    }
  } catch (err) {
    fatal = err;
    console.error('Fatal runner error:', err);
  } finally {
    await browser.close().catch(() => {});
    results.finishedAt = new Date().toISOString();
    saveResults();
    try {
      generateReport(runDir);
    } catch (err) {
      console.error('Report generation failed:', err.message);
    }
  }

  console.log('\n================ SUMMARY ================');
  for (const c of completed) console.log(`${c.status.padEnd(8)} ${c.id} — ${c.title}`);
  console.log(`PASS=${results.summary.passed} FAIL=${results.summary.failed} BLOCKED=${results.summary.blocked}`);
  console.log(`Artifacts: ${runDir}`);

  if (fatal) process.exit(1);
  const hasProblems = results.summary.failed > 0 || results.summary.blocked > 0;
  process.exit(strict && hasProblems ? 1 : 0);
}

main().catch((err) => {
  console.error('Runner failed to start:', err);
  process.exit(1);
});
