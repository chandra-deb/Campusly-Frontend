import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function load() {
  const source = readFileSync(new URL('./public-web-origin.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', compiled)(module, module.exports);
  return module.exports;
}
const { pickPublicWebOrigin } = load();
const FALLBACK = 'https://ncams.tech/';

test('uses the browser origin when it is HTTP(S)', () => {
  assert.equal(pickPublicWebOrigin('https://app.example.com', FALLBACK), 'https://app.example.com');
  assert.equal(pickPublicWebOrigin('http://localhost:5173', FALLBACK), 'http://localhost:5173');
});

test('falls back for app-plus style origins', () => {
  for (const origin of ['null', 'file://', 'file:///android_asset', 'uni-app://localhost', '', undefined, null]) {
    assert.equal(pickPublicWebOrigin(origin, FALLBACK), 'https://ncams.tech');
  }
});
