import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const STORAGE_KEYS = {
  LAST_PUSH_DEVICE_TOKEN: 'cams.notifications.lastDeviceToken',
  NOTIFICATION_PREFERENCE: 'cams.notifications.preference',
};

const APP_ROUTES = {
  STUDENT_HOME: 'modules/student/pages/home',
  STUDENT_ACTIVITY_DETAIL: 'modules/student/pages/activity-detail',
  STUDENT_ATTENDANCE_SCAN: 'modules/student/pages/attendance-scan',
};

function loadLifecycle(options = {}) {
  const storage = new Map();
  const state = {
    accessToken: options.accessToken ?? null,
    preference: options.preference ?? null,
    fcmAvailable: options.fcmAvailable ?? true,
    startCalls: 0,
    fetchCalls: 0,
    deleteCalls: 0,
    consumeCalls: 0,
    registered: [],
    unregistered: [],
    sinks: {},
    registerError: options.registerError ?? null,
    unregisterError: options.unregisterError ?? null,
    startResult: options.startResult ?? { status: 'started' },
    token: options.token ?? 'fcm-token-1',
    pendingTap: options.pendingTap ?? null,
  };

  const storageModule = {
    getStorageValue: (key) => storage.get(key) ?? null,
    setStorageValue: (key, value) => storage.set(key, value),
    removeStorageValue: (key) => storage.delete(key),
  };
  const tokenService = {
    getAccessToken: () => state.accessToken,
  };
  const preferenceService = {
    getNotificationPreference: () => state.preference,
    setNotificationPreference: (value) => { state.preference = value; },
  };
  const fcmService = {
    isFcmNativeAvailable: () => state.fcmAvailable,
    startFcm: async () => {
      state.startCalls++;
      if (typeof options.startFcm === 'function') return options.startFcm(state);
      return state.startResult;
    },
    fetchFcmToken: async () => {
      state.fetchCalls++;
      if (typeof options.fetchFcmToken === 'function') return options.fetchFcmToken(state);
      return state.token;
    },
    deleteFcmToken: async () => {
      state.deleteCalls++;
      return true;
    },
    consumePendingNotificationTap: () => {
      state.consumeCalls++;
      return state.pendingTap;
    },
    setFcmTokenSink: (fn) => { state.sinks.token = fn; },
    setFcmMessageSink: (fn) => { state.sinks.message = fn; },
    setNotificationTapSink: (fn) => { state.sinks.tap = fn; },
  };
  const notificationsApi = {
    registerPushDeviceRequest: async (payload) => {
      state.registered.push(payload);
      if (state.registerError) throw state.registerError;
      return { message: 'Device registered' };
    },
    unregisterPushDeviceRequest: async (payload, accessToken) => {
      state.unregistered.push({ payload, accessToken });
      if (state.unregisterError) throw state.unregisterError;
      return { message: 'Device unregistered' };
    },
  };

  const source = readFileSync(new URL('./push-notifications.service.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((specifier) => {
    if (specifier === '@/app/routes/app-routes') {
      return {
        APP_ROUTES,
        toPageUrl: (path) => (path.startsWith('/') ? path : `/${path}`),
      };
    }
    if (specifier === '@/app/core/constants/storage-keys') return { STORAGE_KEYS };
    if (specifier === '@/app/core/services/storage.service') return storageModule;
    if (specifier === '@/app/core/services/token.service') return tokenService;
    if (specifier === '@/app/core/services/notification-preference.service') return preferenceService;
    if (specifier === '@/app/core/services/fcm.service') return fcmService;
    if (specifier === '@/app/data/api/notifications.api') return notificationsApi;
    throw new Error(`Unexpected dependency: ${specifier}`);
  }, module, module.exports);
  return { service: module.exports, state, storage };
}

async function flushPromises() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

function installUni(overrides = {}) {
  const calls = {
    modals: [],
    relaunches: [],
    toasts: [],
    emits: [],
  };
  globalThis.uni = {
    showModal(options) {
      calls.modals.push(options);
    },
    reLaunch(options) {
      calls.relaunches.push(options);
    },
    showToast(options) {
      calls.toasts.push(options);
    },
    $emit(event, payload) {
      calls.emits.push([event, payload]);
    },
    ...overrides,
  };
  return calls;
}

test.afterEach(() => {
  delete globalThis.uni;
});

test('H5/unsupported platforms do not prompt, initialize or navigate', async () => {
  const calls = installUni();
  const { service, state } = loadLifecycle({ fcmAvailable: false, preference: null });
  assert.equal(service.isPushNotificationAvailable(), false);
  await service.initializePushNotifications();
  assert.equal(calls.modals.length, 0);
  assert.equal(state.startCalls, 0);
  assert.equal((await service.syncPushForAuthenticatedSession()).skipped, true);
  assert.equal(await service.handlePendingNotificationTap(), false);

  const toggle = await service.setNotificationsEnabled(true);
  assert.equal(toggle.ok, false);
  assert.match(toggle.message, /not available/i);
});

test('first-launch consent dialog stores choice and defers OS/FCM work until login', async () => {
  const calls = installUni();
  const { service, state } = loadLifecycle({ accessToken: null, preference: null });

  const modalPromise = service.promptNotificationConsentIfNeeded();
  assert.equal(calls.modals.length, 1);
  assert.equal(calls.modals[0].confirmText, 'Allow');
  assert.match(calls.modals[0].content, /waitlist promotions/i);
  assert.equal(state.startCalls, 0);
  calls.modals[0].success({ confirm: true });
  assert.equal(await modalPromise, 'granted');
  assert.equal(state.preference, 'granted');

  // Opted in but logged out: initialize must not request permission or init FCM.
  await service.initializePushNotifications();
  assert.equal(state.startCalls, 0);
  assert.equal(state.registered.length, 0);

  state.accessToken = 'access-a';
  const result = await service.syncPushForAuthenticatedSession();
  assert.deepEqual(result, { ok: true });
  assert.equal(state.startCalls, 1);
  assert.deepEqual(state.registered, [
    { token: 'fcm-token-1', platform: 'android' },
  ]);
});

test('declining first-launch consent never initializes FCM', async () => {
  const calls = installUni();
  const { service, state } = loadLifecycle({ accessToken: 'access-a', preference: null });
  const modalPromise = service.promptNotificationConsentIfNeeded();
  calls.modals[0].success({ confirm: false });
  assert.equal(await modalPromise, 'declined');
  assert.equal(state.preference, 'declined');

  const result = await service.syncPushForAuthenticatedSession();
  assert.deepEqual(result, { ok: true, skipped: true });
  assert.equal(state.startCalls, 0);
  assert.equal(state.registered.length, 0);
});

test('initialize prompts once on first launch and syncs an already signed-in opted-in session', async () => {
  const calls = installUni({
    showModal(options) {
      calls.modals.push(options);
      options.success({ confirm: true });
    },
  });
  const { service, state } = loadLifecycle({ accessToken: 'access-a', preference: null });
  await service.initializePushNotifications();
  assert.equal(calls.modals.length, 1);
  assert.equal(state.preference, 'granted');
  assert.equal(state.startCalls, 1);
  assert.equal(state.registered.length, 1);

  await service.initializePushNotifications();
  assert.equal(calls.modals.length, 1);
});

test('permission/init errors are returned gracefully and do not upload a token', async () => {
  installUni();
  const { service, state } = loadLifecycle({
    accessToken: 'access-a',
    preference: 'granted',
    startResult: { status: 'error', message: 'Notification permission denied.' },
  });
  const result = await service.syncPushForAuthenticatedSession();
  assert.deepEqual(result, { ok: false, message: 'Notification permission denied.' });
  assert.equal(state.fetchCalls, 0);
  assert.equal(state.registered.length, 0);
});

test('token refresh uploads with previous_token and logout unregisters + deletes native token', async () => {
  globalThis.uni = {};
  const { service, state, storage } = loadLifecycle({
    accessToken: 'access-a',
    preference: 'granted',
    token: 'fcm-token-1',
  });
  await service.syncPushForAuthenticatedSession();
  assert.deepEqual(state.registered, [{ token: 'fcm-token-1', platform: 'android' }]);
  assert.equal(storage.get(STORAGE_KEYS.LAST_PUSH_DEVICE_TOKEN), 'fcm-token-1');

  // Native token refresh handler is wired by sync and updates the backend.
  assert.equal(typeof state.sinks.token, 'function');
  state.token = 'fcm-token-2';
  state.sinks.token('fcm-token-2');
  await flushPromises();
  assert.deepEqual(state.registered[1], {
    token: 'fcm-token-2',
    platform: 'android',
    previous_token: 'fcm-token-1',
  });
  assert.equal(storage.get(STORAGE_KEYS.LAST_PUSH_DEVICE_TOKEN), 'fcm-token-2');

  state.unregisterError = new Error('offline');
  await service.cleanupPushOnLogout('captured-access');
  assert.deepEqual(state.unregistered, [
    { payload: { token: 'fcm-token-2' }, accessToken: 'captured-access' },
  ]);
  assert.equal(state.deleteCalls, 1);
  assert.equal(storage.has(STORAGE_KEYS.LAST_PUSH_DEVICE_TOKEN), false);
});

test('registration upload failures do not throw and can be retried', async () => {
  globalThis.uni = {};
  const { service, state } = loadLifecycle({
    accessToken: 'access-a',
    preference: 'granted',
    registerError: new Error('network down'),
  });
  const result = await service.syncPushForAuthenticatedSession();
  assert.equal(result.ok, false);
  assert.equal(state.registered.length, 1);

  state.registerError = null;
  assert.equal(await service.handleFcmTokenRefresh('fcm-token-9'), true);
  assert.deepEqual(state.registered[1], { token: 'fcm-token-9', platform: 'android' });
});

test('Me toggle enables/disables and reverts rejected opt-in', async () => {
  globalThis.uni = {};
  const { service, state } = loadLifecycle({
    accessToken: null,
    preference: null,
    startResult: { status: 'error', message: 'FCM init failed' },
  });
  const notLoggedIn = await service.setNotificationsEnabled(true);
  assert.equal(notLoggedIn.ok, false);
  assert.equal(state.preference, null);
  assert.equal(state.startCalls, 0);

  state.accessToken = 'access-a';
  const failed = await service.setNotificationsEnabled(true);
  assert.equal(failed.ok, false);
  assert.equal(state.preference, 'declined');

  state.startResult = { status: 'started' };
  const enabled = await service.setNotificationsEnabled(true);
  assert.deepEqual(enabled, { ok: true });
  assert.equal(state.preference, 'granted');
  assert.equal(state.registered.length, 1);

  const disabled = await service.setNotificationsEnabled(false);
  assert.deepEqual(disabled, { ok: true });
  assert.equal(state.preference, 'declined');
  assert.equal(state.unregistered.length, 1);
  assert.equal(state.unregistered[0].accessToken, 'access-a');
  assert.equal(state.deleteCalls, 1);
});

test('foreground message sink emits an event without creating another notification', async () => {
  const calls = installUni();
  const { service, state } = loadLifecycle({
    accessToken: 'access-a',
    preference: 'granted',
  });
  await service.initializePushNotifications();
  state.sinks.message({ title: 'Registration update', body: 'Promoted', data: '{"type":"waitlist_promoted","activity_id":"7"}' });
  assert.equal(calls.emits.length, 1);
  assert.equal(calls.emits[0][0], 'cams:push-message');
  assert.equal(calls.emits[0][1].data, '{"type":"waitlist_promoted","activity_id":"7"}');
});

test('notification payloads route only to existing internal pages with home fallback', () => {
  const { service } = loadLifecycle();
  assert.equal(
    service.resolvePushTarget('{"type":"waitlist_promoted","activity_id":"42"}'),
    '/modules/student/pages/activity-detail?id=42',
  );
  assert.equal(
    service.resolvePushTarget('{"type":"activity_reminder","activity_id":7}'),
    '/modules/student/pages/activity-detail?id=7',
  );
  assert.equal(
    service.resolvePushTarget('{"type":"activity_published","activity_id":"9"}'),
    '/modules/student/pages/activity-detail?id=9',
  );
  assert.equal(service.resolvePushTarget('{"type":"activity_reminder"}'), '/modules/student/pages/home');
  assert.equal(service.resolvePushTarget('{"type":"activity_reminder","activity_id":"../admin"}'), '/modules/student/pages/home');
  assert.equal(service.resolvePushTarget('{"route":"home"}'), '/modules/student/pages/home');
  assert.equal(service.resolvePushTarget('{"route":"attendance"}'), '/modules/student/pages/attendance-scan');
  assert.equal(service.resolvePushTarget('{"route":"activity","activity_id":"5"}'), '/modules/student/pages/activity-detail?id=5');
  assert.equal(service.resolvePushTarget('{"route":"https://evil.example"}'), '/modules/student/pages/home');
  assert.equal(service.resolvePushTarget('{"url":"https://evil.example"}'), '/modules/student/pages/home');
  assert.equal(service.resolvePushTarget('not-json'), '/modules/student/pages/home');
  assert.equal(service.resolvePushTarget(null), '/modules/student/pages/home');
});

test('cold-start pending tap is consumed and navigates to the activity detail route', async () => {
  const calls = installUni();
  const { service, state } = loadLifecycle({
    fcmAvailable: true,
    preference: 'granted',
    pendingTap: '{"type":"activity_reminder","activity_id":"7"}',
  });
  await service.handlePushAppShow();
  assert.equal(state.consumeCalls, 1);
  assert.deepEqual(calls.relaunches, [{ url: '/modules/student/pages/activity-detail?id=7' }]);

  state.pendingTap = null;
  assert.equal(await service.handlePendingNotificationTap(), false);
  assert.equal(calls.relaunches.length, 1);
});

test('tap sink handles foreground/resumed notification taps', async () => {
  const calls = installUni();
  const { service, state } = loadLifecycle({
    accessToken: 'access-a',
    preference: 'granted',
  });
  await service.syncPushForAuthenticatedSession();
  state.sinks.tap('{"type":"activity_published","activity_id":"11"}');
  await flushPromises();
  assert.deepEqual(calls.relaunches, [{ url: '/modules/student/pages/activity-detail?id=11' }]);
});
