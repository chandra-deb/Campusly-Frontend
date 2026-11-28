import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadPolyfill() {
  const source = readFileSync(new URL('./url-search-params.polyfill.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    () => { throw new Error('Unexpected dependency'); }, module, module.exports,
  );
  return module.exports;
}

const { CompatURLSearchParams, installUrlSearchParamsPolyfill } = loadPolyfill();

test('set/get/toString encodes spaces as + and reserved characters as percent escapes', () => {
  const params = new CompatURLSearchParams();
  params.set('token', 'a+b/c=');
  params.set('name', 'Barmon Chandra');
  assert.equal(params.get('token'), 'a+b/c=');
  assert.equal(params.get('name'), 'Barmon Chandra');
  assert.equal(params.toString(), 'token=a%2Bb%2Fc%3D&name=Barmon+Chandra');
  assert.equal(params.size, 2);
});

test('constructor parses a query string with + and percent decoding', () => {
  const params = new CompatURLSearchParams('token=a%2Bb%2Fc%3D&name=Barmon+Chandra');
  assert.equal(params.get('token'), 'a+b/c=');
  assert.equal(params.get('name'), 'Barmon Chandra');
  assert.equal(params.size, 2);
});

test('install adds URLSearchParams only when the scope lacks it', () => {
  const missing = {};
  installUrlSearchParamsPolyfill(missing);
  assert.equal(missing.URLSearchParams, CompatURLSearchParams);

  const original = function Native() {};
  const native = { URLSearchParams: original };
  installUrlSearchParamsPolyfill(native);
  assert.equal(native.URLSearchParams, original);
});

test('install restores URL.prototype.searchParams when the WebView does not expose it', () => {
  class FakeURL {
    constructor(raw) {
      const question = raw.indexOf('?');
      this.search = question === -1 ? '' : raw.slice(question);
    }
  }
  const scope = { URL: FakeURL };
  installUrlSearchParamsPolyfill(scope);
  const parsed = new FakeURL('https://campus.example/a?t=v&w=12');
  assert.equal(parsed.searchParams.get('t'), 'v');
  assert.equal(parsed.searchParams.get('w'), '12');
});
