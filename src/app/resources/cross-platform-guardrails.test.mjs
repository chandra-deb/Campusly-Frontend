import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';

/**
 * Single-trunk H5 + Android (`app-plus`) guardrails.
 *
 * Shared code (pages, composables, stores, models) must not reach for
 * browser-only globals: the Android V8 runtime has no DOM, and several APIs are
 * missing or outdated. Raw browser/OS access belongs in thin adapters under
 * `src/app/core/` or `src/uni_modules/`. Anything else must be listed in
 * `GUARDED_BROWSER_USAGE` with the reason it is safe, so new drift fails CI.
 */

const root = resolve(import.meta.dirname, '../../..');
const srcRoot = resolve(root, 'src');
const ADAPTER_DIRS = ['src/app/core/', 'src/uni_modules/'];

const BROWSER_ONLY_PATTERNS = [
  [/\bwindow\.(?:location|open|navigator|history|matchMedia|addEventListener|removeEventListener|localStorage|sessionStorage|innerWidth|innerHeight)\b/, 'window.*'],
  [/\bdocument\.(?!\s*$)/, 'document.*'],
  [/\bnavigator\./, 'navigator.*'],
  [/\bnew URL\(/, 'new URL()'],
  [/\bTextEncoder\b|\bTextDecoder\b/, 'TextEncoder/TextDecoder'],
  [/\b(?:atob|btoa)\(/, 'atob/btoa'],
  [/\b(?:localStorage|sessionStorage)\b/, 'Web Storage'],
  [/\.replaceAll\(/, 'String.prototype.replaceAll'],
];

/**
 * Pre-existing shared-code usages that are explicitly H5-only or runtime
 * guarded (`typeof window/document !== 'undefined'`) and degrade safely on
 * Android. Do not add entries without a reason; prefer a core adapter.
 */
const GUARDED_BROWSER_USAGE = {
  'src/App.vue': 'H5 deep-link routing; every access is behind typeof window checks and runs only for H5 paths',
  'src/modules/volunteer/pages/volunteer-shift.vue': 'Guarded document/window listeners; uni.onNetworkStatusChange covers app-plus',
  'src/modules/student/pages/attendance-scan.vue': 'H5 html5-qrcode scanner page; app-plus uses the native scanner adapter',
  'src/modules/student/composables/use-activity-discovery.ts': 'Guarded document visibility polling pause',
  'src/modules/president/pages/president-special-checks.vue': 'Spreadsheet import is explicitly H5-only (toast on app-plus)',
  'src/modules/writing/components/composer-leave-sheet.vue': 'H5-only dialog focus trap',
  'src/modules/writing/components/post-composer-modal.vue': 'Guarded window.matchMedia layout hint',
  'src/modules/writing/utils/controls.ts': 'H5-only dialog focus trap',
  'src/modules/writing/utils/h5-history.ts': 'H5-only history guard (installed behind #ifdef-style feature detection)',
  'src/modules/writing/composables/use-writing-leave-guard.ts': 'H5-only history/beforeunload guard, guarded by typeof window',
  'src/modules/writing/composables/use-read-timer.ts': 'Guarded document visibility timer',
};

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = resolve(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else files.push(full);
  }
  return files;
}

function rel(file) {
  return relative(root, file).split('\\').join('/');
}

function sharedSourceFiles() {
  return walk(srcRoot)
    .filter((file) => /\.(?:ts|vue)$/.test(file) && !/\.test\.|\.d\.ts$/.test(file))
    .filter((file) => !ADAPTER_DIRS.some((dir) => rel(file).startsWith(dir)));
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .split(/\r?\n/)
    .map((line) => (/^\s*\/\//.test(line) ? '' : line))
    .join('\n');
}

function findBrowserOnlyUsage(source) {
  const code = stripComments(source);
  return BROWSER_ONLY_PATTERNS.filter(([pattern]) => pattern.test(code)).map(([, label]) => label);
}

test('shared code only touches browser-only globals through adapters or the guarded allowlist', () => {
  const violations = [];
  const seenAllowlisted = new Set();
  for (const file of sharedSourceFiles()) {
    const path = rel(file);
    const used = findBrowserOnlyUsage(readFileSync(file, 'utf8'));
    if (used.length === 0) continue;
    if (path in GUARDED_BROWSER_USAGE) {
      seenAllowlisted.add(path);
      continue;
    }
    violations.push(`${path}: ${used.join(', ')}`);
  }
  assert.deepEqual(
    violations,
    [],
    'Browser-only globals found in shared code. Use uni.* APIs, or move the access into a thin adapter under src/app/core/ (see public-web-origin.service.ts, external-link.service.ts).',
  );
  const stale = Object.keys(GUARDED_BROWSER_USAGE).filter((path) => !seenAllowlisted.has(path));
  assert.deepEqual(stale, [], 'Remove stale GUARDED_BROWSER_USAGE entries that no longer use browser-only globals.');
});

test('pages never read window.location.origin directly (Android origin is not HTTP)', () => {
  const offenders = sharedSourceFiles()
    .map((file) => ({ path: rel(file), code: stripComments(readFileSync(file, 'utf8')) }))
    .filter(({ code }) => /window\.location\??\.origin/.test(code))
    .map(({ path }) => path);
  assert.deepEqual(offenders, [], 'Use getPublicWebOrigin() from public-web-origin.service.ts');
});

test('every fixed bottom bar accounts for the bottom safe-area inset', () => {
  const offenders = [];
  const files = walk(srcRoot).filter((file) => /\.(?:vue|scss)$/.test(file));
  for (const file of files) {
    const source = stripComments(readFileSync(file, 'utf8'));
    const rules = source.match(/[^{}]*\{[^{}]*\}/g) ?? [];
    for (const rule of rules) {
      const isFixedBottom = /position\s*:\s*fixed/.test(rule) && /(?:^|[;{\s])bottom\s*:/.test(rule);
      if (!isFixedBottom) continue;
      // Full-screen backdrops (top and bottom both pinned) are not bottom bars.
      if (/(?:^|[;{\s])top\s*:\s*0/.test(rule) || /(?:^|[;{\s])inset\s*:\s*0/.test(rule)) continue;
      if (!/--app-safe-bottom|safe-area-inset-bottom/.test(rule) && !/bottom\s*:\s*auto/.test(rule)) {
        offenders.push(`${rel(file)}: ${rule.trim().slice(0, 80).replace(/\s+/g, ' ')}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'Fixed bottom bars must use var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))');
});

test('shared code keeps #ifdef blocks to platform glue, not business logic', () => {
  // Conditional compilation is allowed only in adapters, bootstrapping and the
  // two platform-aware pages; business modules stay platform-neutral.
  const allowed = [
    'src/app/core/',
    'src/uni_modules/',
    'src/main.ts',
    'src/App.vue',
    'src/pages/index/',
  ];
  const offenders = walk(srcRoot)
    .filter((file) => /\.(?:ts|vue)$/.test(file) && !/\.test\./.test(file))
    .filter((file) => /^\s*\/\/\s*#ifn?def\b|<!--\s*#ifn?def\b/m.test(readFileSync(file, 'utf8')))
    .map(rel)
    .filter((path) => !allowed.some((prefix) => path.startsWith(prefix)));
  assert.deepEqual(offenders, [], '#ifdef is only allowed in src/app/core, src/uni_modules and app bootstrap files');
});
