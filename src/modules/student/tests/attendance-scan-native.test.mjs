import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, deferred, flush } from '../../volunteer/tests/special-check-harness.mjs';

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

test('APP-PLUS native scan still navigates when scanCode resolves after onHide and before onShow', async () => {
  globalThis.plus = {};
  const pendingScan = deferred();
  const navigations = [];
  const h = pageHarness(PAGE, {
    'html5-qrcode': {
      Html5Qrcode: class { constructor() { throw new Error('html5-qrcode must not start on APP'); } },
      Html5QrcodeSupportedFormats: { QR_CODE: 1 },
    },
    '@/app/core/services/native-scanner.service': {
      scanQrCode: () => pendingScan.promise,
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

  await h.fire('mount');
  await h.fire('onShow');
  // Opening the native scanner overlay hides the underlying page on Android.
  await h.fire('onHide');
  assert.equal(h.state.isVisible.value, false);

  // Native scan resolves while isVisible is still false (before onShow returns).
  pendingScan.resolve({ status: 'success', text: 'https://ncams.tech/a?t=v&w=12&v=34&k=abc123' });
  await flush();

  assert.equal(navigations.length, 1);
  assert.match(navigations[0], /t=v&w=12&v=34&k=abc123/);
  await cleanup(h);
});

test('APP-PLUS waits for the page WebView show event before launching native scanCode', async () => {
  globalThis.plus = {};
  let visible = false;
  const listeners = new Map();
  const mockWebview = {
    isVisible: () => visible,
    addEventListener(event, fn) {
      listeners.set(event, fn);
    },
    removeEventListener(event, fn) {
      if (listeners.get(event) === fn) listeners.delete(event);
    },
  };
  globalThis.getCurrentPages = () => [{ $getAppWebview: () => mockWebview }];

  const scanCalls = [];
  const h = pageHarness(PAGE, {
    'html5-qrcode': {
      Html5Qrcode: class { constructor() { throw new Error('html5-qrcode must not start on APP'); } },
      Html5QrcodeSupportedFormats: { QR_CODE: 1 },
    },
    '@/app/core/services/native-scanner.service': {
      scanQrCode: async () => {
        scanCalls.push('called');
        return { status: 'cancelled' };
      },
    },
    '@/app/routes/app-routes': {
      APP_ROUTES: {
        STUDENT_ATTENDANCE_CONFIRMATION: 'modules/student/pages/attendance-confirmation',
        STUDENT_HOME: 'modules/student/pages/home',
      },
      toPageUrl: route => `/pages/${route}`,
    },
  });

  try {
    await h.fire('mount');
    // Start onShow without awaiting because waitForNativePageReady waits on `show`.
    const onShowDone = h.fire('onShow');
    await flush();

    // Must NOT open __uniappscan before this WebView has finished showing, or
    // this page's showWebview() animation slides in on top of the camera.
    assert.equal(scanCalls.length, 0);
    assert.equal(typeof listeners.get('show'), 'function');

    visible = true;
    listeners.get('show')();
    // Run the 60ms post-show z-order settle timer managed by the harness.
    for (const timer of [...h.timers.values()]) {
      if (timer.ms === 60) timer.fn();
    }
    await onShowDone;
    await flush();

    assert.equal(scanCalls.length, 1);
  } finally {
    delete globalThis.getCurrentPages;
    await cleanup(h);
  }
});
