import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadApiConstants(env) {
  const source = readFileSync(new URL('./api.constants.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText.replaceAll('import.meta', '__meta');
  const module = { exports: {} };
  new Function('require', 'module', 'exports', '__meta', compiled)((specifier) => {
    throw new Error(`Unexpected dependency: ${specifier}`);
  }, module, module.exports, { env });
  return module.exports;
}

test('packaged builds fall back to the resolvable public API host', () => {
  // DCloud cloud packaging does not load .env files, so no VITE_API_BASE_URL
  // is injected. The baked-in fallback must be the live API hostname.
  const { API_CONFIG } = loadApiConstants({});
  assert.equal(API_CONFIG.BASE_URL, 'https://api.nuistcams.icu/api');
});

test('an explicitly injected VITE_API_BASE_URL takes priority', () => {
  const { API_CONFIG } = loadApiConstants({ VITE_API_BASE_URL: 'http://192.168.1.10:8000/api' });
  assert.equal(API_CONFIG.BASE_URL, 'http://192.168.1.10:8000/api');
});

test('a trailing slash in the injected base URL is stripped', () => {
  const { API_CONFIG } = loadApiConstants({ VITE_API_BASE_URL: 'https://api.nuistcams.icu/api/' });
  assert.equal(API_CONFIG.BASE_URL, 'https://api.nuistcams.icu/api');
});

test('notification device endpoints are exposed for FCM lifecycle calls', () => {
  const { NOTIFICATION_ENDPOINTS } = loadApiConstants({});
  assert.equal(NOTIFICATION_ENDPOINTS.REGISTER_DEVICE, '/notifications/devices');
  assert.equal(NOTIFICATION_ENDPOINTS.UNREGISTER_DEVICE, '/notifications/devices/unregister');
});

test('public web base URL defaults to https://ncams.tech for Android builds and respects env overrides', () => {
  assert.equal(loadApiConstants({}).API_CONFIG.PUBLIC_WEB_BASE_URL, 'https://ncams.tech');
  assert.equal(
    loadApiConstants({ VITE_PUBLIC_WEB_BASE_URL: 'https://staging.ncams.tech/' }).API_CONFIG.PUBLIC_WEB_BASE_URL,
    'https://staging.ncams.tech',
  );
  assert.equal(
    loadApiConstants({ VITE_ATTENDANCE_PUBLIC_BASE_URL: 'https://alt.ncams.tech/' }).API_CONFIG.PUBLIC_WEB_BASE_URL,
    'https://alt.ncams.tech',
  );
});
