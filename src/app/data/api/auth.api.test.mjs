import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { rememberWebpushrUser } from '../../core/services/webpushr.service.ts';

const UUID = '550e8400-e29b-41d4-a716-446655440000';
const ME_RESPONSE = { id: UUID, email: 'student@nuist.edu.cn', name: 'Student', user_type: 'STUDENT' };

let response;
const http = {
  async request(args) {
    return response;
  },
};
const constants = {
  API_CONFIG: { REFRESH_ENDPOINT: '/auth/refresh' },
  AUTH_ENDPOINTS: {
    LOGIN: '/auth/login',
    ME: '/auth/me',
    UPDATE_ME: '/auth/me',
    REGISTER_STUDENT: '/auth/register',
    VERIFY_EMAIL: '/auth/verify-email',
    RESEND_VERIFICATION: '/auth/resend-verification',
    FORGOT_PASSWORD: '/auth/forgot-password',
    RESET_PASSWORD: '/auth/reset-password',
  },
};
const webpushr = { rememberWebpushrUser };
const tpnsCalls = [];
const tpns = { bindTpnsUser: (user) => { tpnsCalls.push([user?.id]); } };

const source = readFileSync(new URL('./auth.api.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)((specifier) => {
  if (specifier === '@/app/data/api/http.client') return http;
  if (specifier === '@/app/core/constants/api.constants') return constants;
  if (specifier === '@/app/core/services/webpushr.service') return webpushr;
  if (specifier === '@/app/core/services/tpns.service') return tpns;
  throw new Error(`Unexpected dependency: ${specifier}`);
}, module, module.exports);
const api = module.exports;

function installWebpushr() {
  const calls = [];
  globalThis.window = { webpushr: (...args) => { calls.push(args); } };
  return calls;
}

test.afterEach(() => {
  delete globalThis.window;
  tpnsCalls.length = 0;
});

test('meRequest tags the Webpushr subscriber with the returned user UUID', async () => {
  const calls = installWebpushr();
  response = ME_RESPONSE;
  await api.meRequest();
  assert.deepEqual(calls, [['attributes', { cams_user_id: UUID }]]);
});

test('updateProfileRequest re-tags the subscriber with the returned user UUID', async () => {
  const calls = installWebpushr();
  response = ME_RESPONSE;
  await api.updateProfileRequest({ name: 'New Name' });
  assert.deepEqual(calls, [['attributes', { cams_user_id: UUID }]]);
});

test('meRequest binds the returned user UUID as the TPNS account', async () => {
  response = ME_RESPONSE;
  await api.meRequest();
  assert.deepEqual(tpnsCalls, [[UUID]]);
});

test('updateProfileRequest rebinds the TPNS account', async () => {
  response = ME_RESPONSE;
  await api.updateProfileRequest({ name: 'New Name' });
  assert.deepEqual(tpnsCalls, [[UUID]]);
});
