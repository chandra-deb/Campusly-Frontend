import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadPolyfill() {
  const source = readFileSync(new URL('./runtime-compat.polyfill.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    () => { throw new Error('Unexpected dependency'); },
    module,
    module.exports,
  );
  return module.exports;
}

const { installRuntimeCompatPolyfills } = loadPolyfill();

test('installs replaceAll, at, and Object.hasOwn only when missing', () => {
  const targets = {
    StringPrototype: {},
    ArrayPrototype: {},
    ObjectConstructor: {},
  };
  installRuntimeCompatPolyfills(targets);

  const { replaceAll, at: strAt } = targets.StringPrototype;
  const { at: arrAt } = targets.ArrayPrototype;
  const { hasOwn } = targets.ObjectConstructor;

  assert.equal(replaceAll.call('SPECIAL_CHECK_EVENT', '_', ' '), 'SPECIAL CHECK EVENT');
  assert.equal(replaceAll.call('a-b-c', /-/g, ':'), 'a:b:c');
  assert.throws(() => replaceAll.call('a-b', /-/, ':'), TypeError);
  assert.equal(replaceAll.call('ab', '', '-'), '-a-b-');
  assert.equal(replaceAll.call('foo bar foo', 'foo', (_m, offset) => `#${offset}`), '#0 bar #8');

  assert.equal(arrAt.call(['a', 'b', 'c'], -1), 'c');
  assert.equal(arrAt.call(['a', 'b', 'c'], 5), undefined);
  assert.equal(strAt.call('xyz', -1), 'z');

  assert.equal(hasOwn({ a: 1 }, 'a'), true);
  assert.equal(hasOwn({ a: 1 }, 'toString'), false);

  const original = () => 'native';
  const existing = {
    StringPrototype: { replaceAll: original, at: original },
    ArrayPrototype: { at: original },
    ObjectConstructor: { hasOwn: original },
  };
  installRuntimeCompatPolyfills(existing);
  assert.equal(existing.StringPrototype.replaceAll, original);
  assert.equal(existing.ArrayPrototype.at, original);
  assert.equal(existing.ObjectConstructor.hasOwn, original);
});
