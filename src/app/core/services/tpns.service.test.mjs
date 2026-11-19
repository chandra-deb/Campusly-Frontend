import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initTpns,
  bindTpnsUser,
  unbindTpnsUser,
  getBoundTpnsAccount,
  tpnsRetryDelayMs,
} from './tpns.service.ts';

const UUID = '550e8400-e29b-41d4-a716-446655440000';
const UUID_A = 'aaaaaaaa-e29b-41d4-a716-446655440000';
const UUID_B = 'bbbbbbbb-e29b-41d4-a716-446655440000';

const realSetTimeout = globalThis.setTimeout;

/** Fake native plugin: records data args, exposes callbacks separately. */
function makePlugin({ initSucceeds = true } = {}) {
  const calls = [];
  const plugin = {
    calls,
    pendingInitCallback: null,
    lastBindCallback: null,
    messageHandler: null,
    init(options, callback) {
      calls.push(['init', options]);
      plugin.pendingInitCallback = callback;
      if (initSucceeds) {
        callback({ success: true });
        plugin.pendingInitCallback = null;
      }
    },
    onMessage(handler) {
      calls.push(['onMessage', handler]);
      plugin.messageHandler = handler;
    },
    bindAccount(account, callback) {
      calls.push(['bindAccount', account]);
      plugin.lastBindCallback = callback;
      if (callback) callback({ success: true });
    },
    unbindAccount(account, callback) {
      calls.push(['unbindAccount', account]);
      if (callback) callback({ success: true });
    },
    getToken(callback) {
      calls.push(['getToken']);
      if (callback) callback({ success: true });
    },
    completePendingInit(result) {
      const cb = plugin.pendingInitCallback;
      plugin.pendingInitCallback = null;
      if (cb) cb(result);
    },
  };
  return plugin;
}

/** Install a fake `uni`; pass plugin:null to simulate a missing plugin. */
function installUni({ plugin = 'default', platform = 'android', initSucceeds = true } = {}) {
  const thePlugin = plugin === 'default' ? makePlugin({ initSucceeds }) : plugin;
  const storage = {};
  globalThis.uni = {
    getSystemInfoSync: () => ({ platform }),
    requireNativePlugin: () => thePlugin,
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; },
  };
  return { plugin: thePlugin, calls: thePlugin?.calls ?? [], storage };
}

test.afterEach(() => {
  delete globalThis.uni;
  delete globalThis.__CAMS_TPNS_STATE__;
  globalThis.setTimeout = realSetTimeout;
});

test('initTpns is a no-op when uni is unavailable', () => {
  delete globalThis.uni;
  assert.equal(initTpns(), false);
});

test('initTpns is a no-op when the plugin is unavailable', () => {
  installUni({ plugin: null });
  assert.equal(initTpns(), false);
});

test('initTpns is a no-op on a non-Android platform', () => {
  installUni({ platform: 'ios' });
  assert.equal(initTpns(), false);
});

test('initTpns initializes the plugin and registers the message callback', () => {
  const { calls } = installUni();
  assert.equal(initTpns(), true);
  assert.deepEqual(calls[0], ['init', { debug: false }]);
  assert.equal(calls[1][0], 'onMessage');
});

test('bindTpnsUser binds the CAMS user UUID as the TPNS account', () => {
  const { calls, plugin } = installUni();
  initTpns();
  assert.equal(bindTpnsUser({ id: UUID }), true);
  assert.deepEqual(calls.at(-1), ['bindAccount', UUID]);
  plugin.lastBindCallback({ success: true });
  assert.equal(getBoundTpnsAccount(), UUID);
});

test('bindTpnsUser ignores a user without an id', () => {
  const { calls } = installUni();
  initTpns();
  assert.equal(bindTpnsUser({}), false);
  assert.equal(calls.some(([name]) => name === 'bindAccount'), false);
});

test('bindTpnsUser rebinds on account switch and persists the account', () => {
  const { calls, storage } = installUni();
  initTpns();
  bindTpnsUser({ id: UUID_A });
  bindTpnsUser({ id: UUID_B });
  assert.deepEqual(calls.filter(([n]) => n === 'bindAccount').map(([, a]) => a), [UUID_A, UUID_B]);
  assert.equal(storage.cams_tpns_account, UUID_B);
});

test('unbindTpnsUser unbinds the stored account and clears it', () => {
  const { calls, storage } = installUni();
  initTpns();
  bindTpnsUser({ id: UUID });
  unbindTpnsUser();
  assert.deepEqual(calls.at(-1), ['unbindAccount', UUID]);
  assert.equal(getBoundTpnsAccount(), null);
  assert.equal(storage.cams_tpns_account, undefined);
});

test('unbindTpnsUser is a no-op when nothing is bound', () => {
  const { calls } = installUni();
  initTpns();
  unbindTpnsUser();
  assert.equal(calls.some(([name]) => name === 'unbindAccount'), false);
});

test('a bind requested before registration is applied when init succeeds', () => {
  const { calls, plugin } = installUni({ initSucceeds: false });
  initTpns();
  bindTpnsUser({ id: UUID });
  plugin.completePendingInit({ success: true });
  assert.deepEqual(calls.filter(([n]) => n === 'bindAccount').map(([, a]) => a), [UUID]);
});

test('logout before the init callback completes unbinds the previous session account', () => {
  const { calls, plugin } = installUni({ initSucceeds: false });
  // A previous session bound UUID; storage survives a cold start.
  bindTpnsUser({ id: UUID });
  delete globalThis.__CAMS_TPNS_STATE__;
  initTpns(); // async registerPush in flight; registered is still false
  unbindTpnsUser(); // logout before init succeeds must not lose the unbind
  plugin.completePendingInit({ success: true });
  assert.deepEqual(calls.filter(([n]) => n === 'unbindAccount').map(([, a]) => a), [UUID]);
  assert.deepEqual(calls.filter(([n]) => n === 'bindAccount').map(([, a]) => a), []);
  assert.equal(getBoundTpnsAccount(), null);
});

test('logout while a bind is in flight unbinds the requested account', () => {
  const { calls, plugin } = installUni();
  initTpns(); // init succeeds; registered is true
  // Hold the bind callback open so the bind is still in flight.
  plugin.bindAccount = (account, cb) => {
    calls.push(['bindAccount', account]);
    plugin.lastBindCallback = cb;
  };
  bindTpnsUser({ id: UUID });
  // The intended account must be visible to unbind synchronously.
  assert.equal(getBoundTpnsAccount(), UUID);
  unbindTpnsUser();
  assert.deepEqual(calls.filter(([n]) => n === 'unbindAccount').map(([, a]) => a), [UUID]);
  assert.equal(getBoundTpnsAccount(), null);
  assert.deepEqual(calls.filter(([n]) => n === 'bindAccount').map(([, a]) => a), [UUID]);
});

test('tpnsRetryDelayMs backs off 500ms then 1000ms and then stops', () => {
  assert.equal(tpnsRetryDelayMs(1), 500);
  assert.equal(tpnsRetryDelayMs(2), 1000);
  assert.equal(tpnsRetryDelayMs(3), 0);
});

test('initTpns retries at most three times and never throws on a plugin error', () => {
  // stub globalThis.setTimeout to collect delays and run callbacks synchronously
  const capturedDelays = [];
  globalThis.setTimeout = (cb, delay) => {
    capturedDelays.push(delay);
    cb();
    return 0;
  };
  const { calls, plugin } = installUni({ initSucceeds: false });
  assert.equal(initTpns(), false);
  plugin.completePendingInit({ success: false }); // attempt 1 fails
  plugin.completePendingInit({ success: false }); // attempt 2 fails
  assert.deepEqual(capturedDelays, [500, 1000]);
});

test('a plugin exception never propagates', () => {
  const { plugin } = installUni();
  plugin.bindAccount = () => { throw new Error('native crash'); };
  initTpns();
  assert.doesNotThrow(() => bindTpnsUser({ id: UUID }));
  assert.equal(bindTpnsUser({ id: UUID }), false);
});
