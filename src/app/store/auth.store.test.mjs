import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as Vue from 'vue';
import { rememberWebpushrUser } from '../core/services/webpushr.service.ts';

const UUID = '550e8400-e29b-41d4-a716-446655440000';

let meRequestError = null;
let meRequestCalls = 0;
let meRequestDelay = null;
const tokens = {
  async loginRequest() {
    return { access_token: 'a', refresh_token: 'r', token_type: 'bearer' };
  },
  async meRequest() {
    meRequestCalls++;
    if (meRequestDelay) await meRequestDelay;
    if (meRequestError) throw meRequestError;
    return { id: UUID, user_type: 'STUDENT' };
  },
  async registerStudentRequest() { return { message: 'ok' }; },
  async resendVerificationRequest() { return { message: 'ok' }; },
  async verifyEmailRequest() { return { message: 'ok' }; },
  async forgotPasswordRequest() { return { message: 'ok' }; },
  async resetPasswordRequest() { return { message: 'ok' }; },
};
const tokenService = {
  currentTokens: null,
  clearCalls: 0,
  getTokens() { return tokenService.currentTokens; },
  hydrateTokensFromStorage: () => null,
  saveTokens(tokens) { tokenService.currentTokens = tokens; },
  clearTokens() { tokenService.currentTokens = null; tokenService.clearCalls++; },
};
const pendingVerification = {
  getPendingVerificationStatus: () => ({ hasRecord: false }),
  clearPendingVerification() {},
};
const webpushr = { rememberWebpushrUser };
const presidentShortcut = {
  cleared: 0,
  removePresidentShortcut: () => { presidentShortcut.cleared++; },
};
const pushNotifications = {
  syncCalls: 0,
  cleanupCalls: [],
  async syncPushForAuthenticatedSession() {
    pushNotifications.syncCalls++;
    return { ok: true };
  },
  async cleanupPushOnLogout(accessToken) {
    pushNotifications.cleanupCalls.push(accessToken);
  },
};

function loadTs(relativePath) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(() => {
    throw new Error('Unexpected dependency');
  }, loaded, loaded.exports);
  return loaded.exports;
}
const sessionErrors = loadTs('../core/utils/session-errors.ts');

const source = readFileSync(new URL('./auth.store.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)((specifier) => {
  if (specifier === 'vue') return Vue;
  if (specifier === '@/app/core/services/token.service') return tokenService;
  if (specifier === '@/app/core/services/pending-verification.service') return pendingVerification;
  if (specifier === '@/app/data/api/auth.api') return tokens;
  if (specifier === '@/app/core/services/webpushr.service') return webpushr;
  if (specifier === '@/app/core/services/push-notifications.service') return pushNotifications;
  if (specifier === '@/app/core/services/president-shortcut.service') return presidentShortcut;
  if (specifier === '@/app/core/utils/session-errors') return sessionErrors;
  throw new Error(`Unexpected dependency: ${specifier}`);
}, module, module.exports);
const store = module.exports.useAuthStore();

function installWebpushr() {
  const calls = [];
  globalThis.window = { webpushr: (...args) => { calls.push(args); } };
  return calls;
}

test.afterEach(() => {
  store.logout();
  meRequestError = null;
  meRequestCalls = 0;
  meRequestDelay = null;
  tokenService.clearCalls = 0;
  pushNotifications.syncCalls = 0;
  pushNotifications.cleanupCalls = [];
  delete globalThis.window;
});

test('logout clears the remembered Webpushr user without tagging a new one', async () => {
  const calls = installWebpushr();
  rememberWebpushrUser({ id: UUID });
  assert.equal(globalThis.window.__CAMS_CURRENT_USER__.id, UUID);

  store.logout();

  assert.equal(globalThis.window.__CAMS_CURRENT_USER__, null);
  assert.deepEqual(calls, [['attributes', { cams_user_id: UUID }]]);
});

test('login clears the previously remembered Webpushr user on account switch', async () => {
  const calls = installWebpushr();
  rememberWebpushrUser({ id: UUID });

  await store.login('student@nuist.edu.cn', 'password');

  assert.equal(globalThis.window.__CAMS_CURRENT_USER__, null);
  assert.deepEqual(calls, [['attributes', { cams_user_id: UUID }]]);
});

test('logout and login clear the president Manage shortcut for the departing account', async () => {
  presidentShortcut.cleared = 0;
  store.logout();
  await store.login('student@nuist.edu.cn', 'password');
  assert.equal(presidentShortcut.cleared, 2);
});

test('login syncs push lifecycle and logout unregisters with the captured access token', async () => {
  await store.login('student@nuist.edu.cn', 'password');
  assert.equal(pushNotifications.syncCalls, 1);

  store.logout();
  assert.deepEqual(pushNotifications.cleanupCalls, ['a']);
  store.logout();
  assert.deepEqual(pushNotifications.cleanupCalls, ['a', null]);
});

test('server hydration keeps the session when the profile request fails with a network error', async () => {
  await store.login('student@nuist.edu.cn', 'password');
  meRequestError = { statusCode: 0, message: 'Network request failed' };

  const ok = await store.hydrateSessionFromServer();

  assert.equal(ok, false);
  assert.equal(store.isAuthenticated.value, true);
  assert.equal(tokenService.clearCalls, 0);
  assert.equal(store.sessionHydrationError.value, 'network');
});

test('server hydration logs out when the profile request is genuinely unauthorized', async () => {
  await store.login('student@nuist.edu.cn', 'password');
  meRequestError = { statusCode: 401 };

  await store.hydrateSessionFromServer();

  assert.equal(store.isAuthenticated.value, false);
  assert.equal(tokenService.clearCalls, 1);
  assert.equal(store.sessionHydrationError.value, null);
});

test('a retry after a transient hydration failure restores the profile and clears the error', async () => {
  await store.login('student@nuist.edu.cn', 'password');
  meRequestError = { statusCode: 0 };
  await store.hydrateSessionFromServer();
  assert.equal(store.sessionHydrationError.value, 'network');

  meRequestError = null;
  await store.retrySessionHydration();

  assert.equal(store.user.value.id, UUID);
  assert.equal(store.sessionHydrationError.value, null);
  assert.equal(store.isAuthenticated.value, true);
});

test('concurrent server hydration calls coalesce onto one request and both await its outcome', async () => {
  await store.login('student@nuist.edu.cn', 'password');
  let release;
  meRequestDelay = new Promise((resolve) => { release = resolve; });

  const first = store.hydrateSessionFromServer();
  const second = store.hydrateSessionFromServer();

  release();
  const [ok1, ok2] = await Promise.all([first, second]);

  assert.equal(meRequestCalls, 1);
  assert.equal(ok1, true);
  assert.equal(ok2, true);
  assert.equal(store.user.value.id, UUID);
});
