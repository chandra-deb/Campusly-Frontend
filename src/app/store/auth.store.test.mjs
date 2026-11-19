import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as Vue from 'vue';
import { rememberWebpushrUser } from '../core/services/webpushr.service.ts';

const UUID = '550e8400-e29b-41d4-a716-446655440000';

let meRequestCalls = 0;
const tpns = { unbindCalls: 0, unbindTpnsUser: () => { tpns.unbindCalls += 1; } };

const tokens = {
  async loginRequest() {
    return { access_token: 'a', refresh_token: 'r', token_type: 'bearer' };
  },
  async meRequest() {
    meRequestCalls += 1;
    return { id: UUID, user_type: 'STUDENT' };
  },
  async registerStudentRequest() { return { message: 'ok' }; },
  async resendVerificationRequest() { return { message: 'ok' }; },
  async verifyEmailRequest() { return { message: 'ok' }; },
  async forgotPasswordRequest() { return { message: 'ok' }; },
  async resetPasswordRequest() { return { message: 'ok' }; },
};
const tokenService = {
  getTokens: () => null,
  hydrateTokensFromStorage: () => null,
  saveTokens() {},
  clearTokens() {},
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
  if (specifier === '@/app/core/services/tpns.service') return tpns;
  if (specifier === '@/app/core/services/president-shortcut.service') return presidentShortcut;
  throw new Error(`Unexpected dependency: ${specifier}`);
}, module, module.exports);
const store = module.exports.useAuthStore();

function installWebpushr() {
  const calls = [];
  globalThis.window = { webpushr: (...args) => { calls.push(args); } };
  return calls;
}

test.afterEach(() => {
  delete globalThis.window;
  tpns.unbindCalls = 0;
  meRequestCalls = 0;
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

test('logout() calls unbindTpnsUser() exactly once', () => {
  store.logout();
  assert.equal(tpns.unbindCalls, 1);
});

test('login() calls unbindTpnsUser() exactly once', async () => {
  await store.login('student@nuist.edu.cn', 'password');
  assert.equal(tpns.unbindCalls, 1);
});

test('hydrateSessionFromServer() with a valid user calls meRequest and stores the returned user', async () => {
  await store.login('student@nuist.edu.cn', 'password'); // establish a session to hydrate
  meRequestCalls = 0;
  assert.equal(await store.hydrateSessionFromServer(), true);
  assert.equal(meRequestCalls, 1);
  assert.deepEqual(store.user.value, { id: UUID, user_type: 'STUDENT' });
});
