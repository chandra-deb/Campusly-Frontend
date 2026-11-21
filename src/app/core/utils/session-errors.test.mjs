import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('./session-errors.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(() => {
  throw new Error('session-errors should not depend on any module');
}, module, module.exports);
const { isSessionInvalidError } = module.exports;

test('only 401 and 403 are treated as an invalid session', () => {
  const cases = [
    [{ statusCode: 401 }, true],
    [{ statusCode: 403 }, true],
    [{ statusCode: 0 }, false],
    [{ statusCode: 503 }, false],
    [{ statusCode: 404 }, false],
    [new Error('Network request failed'), false],
    [null, false],
    [undefined, false],
  ];
  for (const [error, expected] of cases) {
    assert.equal(isSessionInvalidError(error), expected, `statusCode ${error?.statusCode ?? typeof error}`);
  }
});
