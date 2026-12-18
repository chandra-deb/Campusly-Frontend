import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { hmacSha256Hex } from './hmac.ts';

function loadSpecialCheck() {
  const source = readFileSync(new URL('./special-check.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)((specifier) => {
    if (specifier === './hmac') return { hmacSha256Hex };
    throw new Error(`Unexpected dependency: ${specifier}`);
  }, module, module.exports);
  return module.exports;
}
const sc = loadSpecialCheck();

test('30s interval and remaining seconds use server time + elapsed local', () => {
  assert.equal(sc.SPECIAL_QR_INTERVAL_SECONDS, 30);
  assert.equal(sc.specialQrInterval(1731790000), 57726333);
  assert.equal(sc.specialQrRemainingSeconds(1731790000, 1000, 1000), 20);
  assert.equal(sc.specialQrRemainingSeconds(1731790000, 1000, 11000), 10);
});
test('token is first 16 lowercase hex chars of HMAC-SHA256 and payload is raw', async () => {
  assert.equal(await sc.specialQrToken('a'.repeat(64), 456, 789, 57726333), '40af9f9fa1d99b1a');
  assert.equal(sc.specialQrPayload(456, 789, '40af9f9fa1d99b1a'), '456:789:40af9f9fa1d99b1a');
});

test('pure-JS HMAC fallback works when both crypto and TextEncoder are absent (Android V8)', async () => {
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const originalTextEncoder = Object.getOwnPropertyDescriptor(globalThis, 'TextEncoder');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'TextEncoder', { value: undefined, configurable: true });
  try {
    assert.equal(await sc.specialQrToken('a'.repeat(64), 456, 789, 57726333), '40af9f9fa1d99b1a');
  } finally {
    if (originalCrypto) Object.defineProperty(globalThis, 'crypto', originalCrypto);
    if (originalTextEncoder) Object.defineProperty(globalThis, 'TextEncoder', originalTextEncoder);
  }
});
