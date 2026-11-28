import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const PAGE = 'src/modules/student/pages/attendance-scan.vue';

function fixture(outcome) {
  // The page reads `typeof plus !== 'undefined'` at setup time.
  globalThis.plus = {};
  const calls = [];
  const navigations = [];
  const h = pageHarness(PAGE, {
    'html5-qrcode': {
      Html5Qrcode: class { constructor() { throw new Error('html5-qrcode must not start on APP'); } },
      Html5QrcodeSupportedFormats: { QR_CODE: 1 },
    },
    '@/app/core/services/native-scanner.service': {
      scanQrCode: async () => { calls.push(outcome); return outcome; },
    },
    '@/app/routes/app-routes': {
      APP_ROUTES: {
        STUDENT_ATTENDANCE_CONFIRMATION: 'modules/student/pages/attendance-confirmation',
        STUDENT_HOME: 'modules/student/pages/home',
      },
      toPageUrl: route => `/pages/${route}`,
    },
    uni: {
      redirectTo: ({ url }) => navigations.push(url),
      reLaunch: ({ url }) => navigations.push(url),
    },
  });
  return { h, calls, navigations };
}

async function cleanup(h) {
  await h.fire('unmount');
  delete globalThis.plus;
}

test('APP-PLUS launches native scan once and redirects with the exact QR params', async () => {
  const { h, calls, navigations } = fixture({ status: 'success', text: 't=v&w=12&v=34&k=abc123' });
  await h.fire('mount');
  await h.fire('onShow');
  assert.equal(calls.length, 1);
  assert.equal(navigations.length, 1);
  assert.match(navigations[0], /t=v&w=12&v=34&k=abc123/);

  await h.fire('onShow');
  assert.equal(calls.length, 1, 'returning from the camera must not reopen it');
  await cleanup(h);
});

test('APP-PLUS cancel leaves the scan action available', async () => {
  const { h, calls, navigations } = fixture({ status: 'cancelled' });
  await h.fire('mount');
  await h.fire('onShow');
  assert.equal(calls.length, 1);
  assert.equal(navigations.length, 0);
  assert.equal(h.state.nativeBusy.value, false);

  await h.state.runNativeScan();
  assert.equal(calls.length, 2);
  await cleanup(h);
});

test('APP-PLUS permission failure shows a retry message without navigating', async () => {
  const { h, navigations } = fixture({ status: 'error', message: 'scanCode:fail permission denied' });
  await h.fire('mount');
  await h.fire('onShow');
  assert.equal(navigations.length, 0);
  assert.match(h.state.nativeError.value, /permission denied/);
  await cleanup(h);
});
