import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadService() {
  const source = readFileSync(new URL('./fcm.service.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    () => { throw new Error('Unexpected dependency'); }, module, module.exports,
  );
  return module.exports;
}

const {
  startFcm,
  fetchFcmToken,
  deleteFcmToken,
  consumePendingNotificationTap,
  registerFcmNativeApi,
  isFcmNativeAvailable,
  setFcmTokenSink,
  setFcmMessageSink,
  setNotificationTapSink,
  resetFcmServiceState,
} = loadService();

function nativeApi({
  initResult = 'success',
  permissionStatus = 'granted',
  token = 'fcm-token-1',
  deleteSuccess = true,
  pendingTap = null,
} = {}) {
  return {
    calls: [],
    tokenHandler: null,
    messageHandler: null,
    tapHandler: null,
    initFcm(options) {
      this.calls.push('init');
      if (initResult === 'success') options.success?.();
      else options.fail?.({ errCode: 1002, errMsg: initResult });
    },
    getFcmToken(options) {
      this.calls.push('getToken');
      options.success?.({ token });
    },
    deleteFcmToken(options) {
      this.calls.push('deleteToken');
      if (deleteSuccess) options.success?.();
      else options.fail?.({ errCode: 1002, errMsg: 'delete failed' });
    },
    onFcmToken(handler) {
      this.calls.push('onToken');
      this.tokenHandler = handler;
    },
    onFcmMessage(handler) {
      this.calls.push('onMessage');
      this.messageHandler = handler;
    },
    onNotificationTap(handler) {
      this.calls.push('onTap');
      this.tapHandler = handler;
    },
    consumePendingNotificationTap() {
      this.calls.push('consumePendingTap');
      return pendingTap;
    },
    getNotificationPermissionStatus() {
      this.calls.push('permissionStatus');
      return permissionStatus;
    },
  };
}

function permissionApi(result = { granted: ['android.permission.POST_NOTIFICATIONS'] }) {
  return {
    calls: [],
    requestPermissions(permissions, success) {
      this.calls.push(permissions);
      success(result);
    },
  };
}

test.beforeEach(() => {
  resetFcmServiceState();
});

test('startFcm reports an error when no native plugin is registered', async () => {
  registerFcmNativeApi(null);
  const outcome = await startFcm(null);
  assert.equal(outcome.status, 'error');
  assert.match(outcome.message, /not available/);
  assert.equal(isFcmNativeAvailable(), false);
});

test('startFcm skips the OS permission prompt when Android does not require it', async () => {
  const api = nativeApi({ permissionStatus: 'not_required' });
  const permissions = permissionApi();
  const outcome = await startFcm(permissions, api);
  assert.deepEqual(outcome, { status: 'started' });
  assert.deepEqual(permissions.calls, []);
  assert.ok(api.calls.indexOf('onToken') < api.calls.indexOf('init'));
  assert.ok(api.calls.indexOf('onMessage') < api.calls.indexOf('init'));
  assert.ok(api.calls.indexOf('onTap') < api.calls.indexOf('init'));
});

test('startFcm requests POST_NOTIFICATIONS on Android 13+ when denied', async () => {
  const api = nativeApi({ permissionStatus: 'denied' });
  const permissions = permissionApi();
  const outcome = await startFcm(permissions, api);
  assert.deepEqual(outcome, { status: 'started' });
  assert.deepEqual(permissions.calls, [['android.permission.POST_NOTIFICATIONS']]);
  assert.ok(api.calls.includes('init'));
});

test('startFcm does not initialize when notification permission is denied', async () => {
  const api = nativeApi({ permissionStatus: 'denied' });
  const permissions = permissionApi({ deniedAlways: ['android.permission.POST_NOTIFICATIONS'] });
  const outcome = await startFcm(permissions, api);
  assert.equal(outcome.status, 'error');
  assert.match(outcome.message, /disabled/i);
  assert.deepEqual(api.calls.filter((call) => call === 'init'), []);
});

test('startFcm initializes only once per registered native API', async () => {
  const api = nativeApi({ permissionStatus: 'granted' });
  await startFcm(null, api);
  await startFcm(null, api);
  assert.equal(api.calls.filter((call) => call === 'init').length, 1);
});

test('startFcm forwards token, message and tap payloads to the configured sinks', async () => {
  const api = nativeApi();
  const tokens = [];
  const messages = [];
  const taps = [];
  setFcmTokenSink((token) => tokens.push(token));
  setFcmMessageSink((message) => messages.push(message));
  setNotificationTapSink((data) => taps.push(data));
  try {
    await startFcm(null, api);
    api.tokenHandler('fcm-token-1');
    api.messageHandler({ title: 'Campusly', body: 'You are registered', data: '{"id":"7"}' });
    api.tapHandler('{"type":"activity_reminder","activity_id":"7"}');
    assert.deepEqual(tokens, ['fcm-token-1']);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].title, 'Campusly');
    assert.equal(taps.length, 1);
  } finally {
    setFcmTokenSink(null);
    setFcmMessageSink(null);
    setNotificationTapSink(null);
  }
});

test('startFcm surfaces the native init failure message', async () => {
  const api = nativeApi({ initResult: 'bad google-services.json' });
  const outcome = await startFcm(null, api);
  assert.deepEqual(outcome, { status: 'error', message: 'bad google-services.json' });
});

test('fetchFcmToken, deleteFcmToken and pending taps degrade safely', async () => {
  registerFcmNativeApi(nativeApi({ token: 'fcm-token-2', pendingTap: '{"type":"home"}' }));
  assert.equal(isFcmNativeAvailable(), true);
  assert.equal(await fetchFcmToken(), 'fcm-token-2');
  assert.equal(await deleteFcmToken(), true);
  assert.equal(consumePendingNotificationTap(), '{"type":"home"}');

  registerFcmNativeApi(null);
  assert.equal(await fetchFcmToken(), null);
  assert.equal(await deleteFcmToken(), false);
  assert.equal(consumePendingNotificationTap(), null);
});
