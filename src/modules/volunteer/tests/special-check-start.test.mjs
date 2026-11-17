import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ApiError, deferred, flush, pageHarness } from './special-check-harness.mjs';

const ready = (over = {}) => ({
  activityId: 789, activityTitle: 'Hackathon', orgName: 'Green Club',
  sessionId: 12, sessionNumber: 1, activityEndsAt: null,
  attendance: { status: 'none', window: null },
  specialCheckWindowOpen: true, ...over,
});

function fixture(options = {}) {
  const navigation = [], starts = [], ends = [], backs = [];
  let response = { serverTime: '2026-11-17T10:00:00Z', assignment: ready(options.assignment) };
  let loadFail = false, navFail = options.navFail === true, endFail = options.endFail === true;
  const autoNavSuccess = options.autoNavSuccess !== false;
  const h = pageHarness('src/modules/volunteer/pages/special-check-start.vue', {
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: async () => { if (loadFail) throw new Error('offline'); return response; },
      startVolunteerShift: async (id) => {
        starts.push(id);
        if (options.start) await options.start.promise;
        if (options.startCode) throw new ApiError('Already on shift', 400, { error_code: options.startCode });
        if (options.startFail) throw new ApiError('Not assigned', 403, { message: 'Not assigned' });
        return { activeWindows: [], secretKey: 'memory-only', sessionId: id };
      },
      endVolunteerShift: async (id) => {
        ends.push(id);
        if (endFail) throw new Error('network');
        return { message: 'ok', durationMinutes: 1, totalScans: 0 };
      },
    },
    uni: {
      navigateTo: (o) => { navigation.push(o.url); if (navFail) o.fail?.({ errMsg: 'navigateTo:fail' }); else if (autoNavSuccess) o.success?.(); },
      navigateBack: () => backs.push(true), showToast() {},
    },
  });
  return { ...h, navigation, starts, ends, backs,
    setResponse: (r) => { response = r; }, failLoad: () => { loadFail = true; }, failEnd: () => { endFail = true; } };
}

test('closed window shows state and never starts the shift', async () => {
  const h = fixture({ assignment: { specialCheckWindowOpen: false } });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  assert.equal(h.state.phase.value, 'closed');
  await h.state.start();
  assert.deepEqual(h.starts, []);
  assert.match(await h.html(), /window is closed/i);
  assert.match(await h.html(), /disabled/);
});

test('changed assignment or failed refresh blocks start', async () => {
  const h = fixture();
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  h.setResponse({ serverTime: '2026-11-17T10:00:00Z', assignment: ready({ sessionId: 13 }) });
  await h.state.start();
  assert.deepEqual(h.starts, []);
  assert.equal(h.state.phase.value, 'error');
  assert.match(h.state.errorMessage.value, /no longer available/);
});

test('explicit start accepts empty active_windows and opens the scanner with both IDs', async () => {
  const h = fixture();
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  await h.state.start();
  assert.deepEqual(h.starts, [12]);
  assert.match(h.navigation.at(-1), /special-check-scan\?activityId=789&sessionId=12$/);
});

test('ALREADY_ON_SHIFT is tolerated; other start errors show a message and allow retry', async () => {
  const a = fixture({ startCode: 'ALREADY_ON_SHIFT' });
  await a.fire('onLoad', { activityId: '789', sessionId: '12' }); await a.state.start();
  assert.match(a.navigation.at(-1), /special-check-scan/);
  const b = fixture({ startFail: true });
  await b.fire('onLoad', { activityId: '789', sessionId: '12' }); await b.state.start();
  assert.equal(b.state.phase.value, 'error');
  assert.equal(b.navigation.length, 0);
  assert.match(b.state.errorMessage.value, /Not assigned/);
});

test('double tap cannot start twice', async () => {
  const start = deferred();
  const h = fixture({ start });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  const a = h.state.start(), b = h.state.start();
  await flush();
  assert.equal(h.starts.length, 1, 'isStarting guard blocks the second tap');
  start.resolve(); await Promise.all([a, b]);
});

test('navigation failure ends the started shift once; cleanup failure shows the uncertain state', async () => {
  for (const endFail of [false, true]) {
    const h = fixture({ navFail: true, endFail });
    await h.fire('onLoad', { activityId: '789', sessionId: '12' });
    await h.state.start();
    await flush();
    assert.deepEqual(h.ends, [12]);
    assert.equal(h.state.phase.value, endFail ? 'uncertain' : 'ready');
    assert.deepEqual(h.ends, [12], 'no automatic cleanup retry');
  }
});

test('a retry after a recovered navigation failure gets its own cleanup attempt', async () => {
  const h = fixture({ navFail: true });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  await h.state.start(); await flush();
  assert.deepEqual(h.starts, [12]);
  assert.deepEqual(h.ends, [12]);
  assert.equal(h.state.phase.value, 'ready');
  await h.state.start(); await flush();
  assert.deepEqual(h.starts, [12, 12]);
  assert.deepEqual(h.ends, [12, 12], 'the retried shift must also be ended once');
  assert.equal(h.state.phase.value, 'ready');
});

test('backing out while start is in flight ends the shift when the start resolves', async () => {
  const start = deferred();
  const h = fixture({ start });
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  const pending = h.state.start();
  await h.fire('unmount');
  start.resolve(); await pending; await flush();
  assert.deepEqual(h.ends, [12]);
  assert.equal(h.navigation.length, 0);
});

test('hiding the page never ends a shift', async () => {
  const h = fixture({ autoNavSuccess: false }); // keep startedSessionId set
  await h.fire('onLoad', { activityId: '789', sessionId: '12' });
  await h.state.start();
  await h.fire('onHide');
  assert.deepEqual(h.ends, []);
});

test('start page is registered as a protected route', () => {
  const routes = readFileSync(new URL('../../../app/routes/app-routes.ts', import.meta.url), 'utf8');
  const pages = readFileSync(new URL('../../../pages.json', import.meta.url), 'utf8');
  assert.match(routes, /APP_ROUTES\.VOLUNTEER_SPECIAL_CHECK_START,/);
  assert.match(pages, /"path": "modules\/volunteer\/pages\/special-check-start"/);
});
