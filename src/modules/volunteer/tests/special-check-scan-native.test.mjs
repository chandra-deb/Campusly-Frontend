import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, deferred, flush } from './special-check-harness.mjs';

const PAGE = 'src/modules/volunteer/pages/special-check-scan.vue';

function fixture(outcome) {
  globalThis.plus = {};
  const previews = [];
  const h = pageHarness(PAGE, {
    'html5-qrcode': {
      Html5Qrcode: class { constructor() { throw new Error('html5-qrcode must not start on APP'); } },
    },
    '@/app/core/services/native-scanner.service': { scanQrCode: async () => outcome },
    '@/app/data/api/special-checks.api': {
      getVolunteerSpecialStatus: async () => ({
        activityTitle: 'Activity', totalMarked: 0, windowOpen: true, isOnShift: true,
      }),
      previewSpecialQr: async (_id, payload) => {
        previews.push(payload);
        return {
          status: 'ELIGIBLE',
          student: { studentId: 456, universityId: 'STU-1', name: 'A' },
          markedAt: '',
        };
      },
      markSpecialManually: async () => ({ status: 'MARKED' }),
      searchSpecialCheckStudents: async () => [],
      scanSpecialQr: async () => ({ status: 'MARKED' }),
    },
  });
  h.state.activityId.value = 789;
  return { h, previews };
}

async function cleanup(h) {
  await h.fire('unmount');
  delete globalThis.plus;
}

test('APP-PLUS native QR result is previewed before any mark is created', async () => {
  const { h, previews } = fixture({ status: 'success', text: 'STU-QR-1' });
  await h.fire('mount');
  await h.fire('onShow');
  await h.state.loadStatus();
  await flush();
  await h.state.runNativeScan();
  await flush();
  assert.deepEqual(previews, ['STU-QR-1']);
  assert.equal(h.state.showMarkConfirm.value, true);
  await cleanup(h);
});

test('APP-PLUS native scan failure surfaces the message without previewing', async () => {
  const { h, previews } = fixture({ status: 'error', message: 'scanCode:fail permission denied' });
  await h.fire('mount');
  await h.fire('onShow');
  await h.state.loadStatus();
  await flush();
  await h.state.runNativeScan();
  await flush();
  assert.deepEqual(previews, []);
  assert.match(h.state.scanError.value, /permission denied/);
  await cleanup(h);
});

test('APP-PLUS native scan still previews when native camera triggers onHide/onShow cycle', async () => {
  globalThis.plus = {};
  const pendingScan = deferred();
  const previews = [];
  const h = pageHarness(PAGE, {
    'html5-qrcode': {
      Html5Qrcode: class { constructor() { throw new Error('html5-qrcode must not start on APP'); } },
    },
    '@/app/core/services/native-scanner.service': { scanQrCode: () => pendingScan.promise },
    '@/app/data/api/special-checks.api': {
      getVolunteerSpecialStatus: async () => ({
        activityTitle: 'Activity', totalMarked: 0, windowOpen: true, isOnShift: true,
      }),
      previewSpecialQr: async (_id, payload) => {
        previews.push(payload);
        return {
          status: 'ELIGIBLE',
          student: { studentId: 456, universityId: 'STU-1', name: 'A' },
          markedAt: '',
        };
      },
      markSpecialManually: async () => ({ status: 'MARKED' }),
      searchSpecialCheckStudents: async () => [],
      scanSpecialQr: async () => ({ status: 'MARKED' }),
    },
  });
  h.state.activityId.value = 789;
  await h.fire('mount');
  await h.fire('onShow');
  await h.state.loadStatus();
  await flush();

  const scanPromise = h.state.runNativeScan();
  // Native scanner Activity hides the page, then returns via onShow before/after resolving.
  await h.fire('onHide');
  await h.fire('onShow');
  assert.equal(h.state.phase.value, 'ready', 'returning from native scan must not reset phase to loading');

  pendingScan.resolve({ status: 'success', text: 'STU-QR-RACE' });
  await scanPromise;
  await flush();

  assert.deepEqual(previews, ['STU-QR-RACE']);
  assert.equal(h.state.showMarkConfirm.value, true);
  await cleanup(h);
});
