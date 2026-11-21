import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadTs(relativePath, dependencies) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((specifier) => {
    if (!(specifier in dependencies)) throw new Error(`Unexpected dependency: ${specifier}`);
    return dependencies[specifier];
  }, module, module.exports);
  return module.exports;
}

const sessionErrors = loadTs('../../core/utils/session-errors.ts', {});

let currentTokens = { accessToken: 'a', refreshToken: 'r', tokenType: 'Bearer' };
let refreshError = null;
let refreshCalls = 0;
let logoutCalls = 0;
let requestQueue = [];

const http = loadTs('./http.client.ts', {
  '@/app/core/constants/api.constants': {
    API_CONFIG: {
      BASE_URL: 'https://api.example.com',
      REFRESH_ENDPOINT: '/auth/refresh',
      REQUEST_TIMEOUT_MS: 10000,
    },
  },
  '@/app/core/services/token.service': {
    getAccessToken: () => currentTokens?.accessToken ?? null,
    getRefreshToken: () => currentTokens?.refreshToken ?? null,
    getTokens: () => currentTokens,
    saveTokens: (tokens) => { currentTokens = tokens; },
    clearTokens: () => { currentTokens = null; },
  },
  '@/app/core/services/token-refresh.service': {
    async refreshAccessToken() {
      refreshCalls++;
      if (refreshError) throw refreshError;
      return 'refreshed-access';
    },
  },
  '@/app/store/auth.store': {
    useAuthStore: () => ({ logout() { logoutCalls++; } }),
  },
  '@/app/core/utils/session-errors': sessionErrors,
});

globalThis.uni = {
  request(args) {
    const next = requestQueue.shift();
    if (!next) throw new Error('No queued response');
    if (next.networkError) {
      args.fail({ errMsg: next.networkError });
      return;
    }
    args.success({ statusCode: next.statusCode, data: next.data ?? {} });
  },
};

test.afterEach(() => {
  currentTokens = { accessToken: 'a', refreshToken: 'r', tokenType: 'Bearer' };
  refreshError = null;
  refreshCalls = 0;
  logoutCalls = 0;
  requestQueue = [];
});

test.after(() => {
  delete globalThis.uni;
});

test('a network failure on the original request does not log out', async () => {
  requestQueue = [{ networkError: 'request:fail timeout' }];

  await assert.rejects(() => http.request({ url: '/protected' }), (error) => error.statusCode === 0);

  assert.equal(logoutCalls, 0);
});

test('a network failure while refreshing after a 401 does not log out', async () => {
  requestQueue = [{ statusCode: 401, data: { message: 'expired' } }];
  refreshError = { statusCode: 0, message: 'Network request failed' };

  await assert.rejects(() => http.request({ url: '/protected' }));

  assert.equal(refreshCalls, 1);
  assert.equal(logoutCalls, 0);
});

test('a genuinely rejected refresh token still logs out', async () => {
  requestQueue = [{ statusCode: 401, data: { message: 'expired' } }];
  refreshError = { statusCode: 401 };

  await assert.rejects(() => http.request({ url: '/protected' }));

  assert.equal(refreshCalls, 1);
  assert.equal(logoutCalls, 1);
});

test('a successful refresh and retry returns data without logging out', async () => {
  requestQueue = [
    { statusCode: 401, data: { message: 'expired' } },
    { statusCode: 200, data: { ok: true } },
  ];

  const data = await http.request({ url: '/protected' });

  assert.deepEqual(data, { ok: true });
  assert.equal(logoutCalls, 0);
});
