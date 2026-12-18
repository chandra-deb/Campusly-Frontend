import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadApi() {
  const requests = [];
  const source = readFileSync(new URL('./notifications.api.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((specifier) => {
    if (specifier === '@/app/core/constants/api.constants') {
      return {
        NOTIFICATION_ENDPOINTS: {
          REGISTER_DEVICE: '/notifications/devices',
          UNREGISTER_DEVICE: '/notifications/devices/unregister',
        },
      };
    }
    if (specifier === '@/app/data/api/http.client') {
      return {
        request: async (options) => {
          requests.push(options);
          return { message: 'ok' };
        },
      };
    }
    throw new Error(`Unexpected dependency: ${specifier}`);
  }, module, module.exports);
  return { api: module.exports, requests };
}

test('register sends platform and optional previous_token to the authenticated endpoint', async () => {
  const { api, requests } = loadApi();
  await api.registerPushDeviceRequest({
    token: 'fcm-token-1',
    platform: 'android',
    previous_token: 'fcm-token-0',
  });
  assert.deepEqual(requests[0], {
    url: '/notifications/devices',
    method: 'POST',
    data: {
      token: 'fcm-token-1',
      platform: 'android',
      previous_token: 'fcm-token-0',
    },
  });
});

test('unregister can carry the captured access token during logout', async () => {
  const { api, requests } = loadApi();
  await api.unregisterPushDeviceRequest({ token: 'fcm-token-1' }, 'access-123');
  assert.deepEqual(requests[0], {
    url: '/notifications/devices/unregister',
    method: 'POST',
    data: { token: 'fcm-token-1' },
    skipAuth: true,
    retryOnUnauthorized: false,
    header: { Authorization: 'Bearer access-123' },
  });
});

test('unregister uses normal request auth when no explicit token is supplied', async () => {
  const { api, requests } = loadApi();
  await api.unregisterPushDeviceRequest({ token: 'fcm-token-1' });
  assert.equal(requests[0].skipAuth, false);
  assert.equal(requests[0].header, undefined);
});
