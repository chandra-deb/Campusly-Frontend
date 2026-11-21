import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

class ApiError extends Error {
  constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; }
}

const source = readFileSync(new URL('./discussion-error.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)((specifier) => {
  if (specifier === '@/app/data/api/http.client') return { ApiError };
  throw new Error(`Unexpected dependency: ${specifier}`);
}, module, module.exports);
const E = module.exports;

test('extractDiscussionDetail prefers message, then detail, then error', () => {
  assert.equal(E.extractDiscussionDetail({ message: 'Auth failed', detail: 'other' }), 'Auth failed');
  assert.equal(E.extractDiscussionDetail({ detail: 'Discussion temporarily unavailable' }), 'Discussion temporarily unavailable');
  assert.equal(E.extractDiscussionDetail({ error: 'Conflict Error' }), 'Conflict Error');
  assert.equal(E.extractDiscussionDetail('plain text'), 'plain text');
});

test('extractDiscussionDetail never echoes an empty or structured payload', () => {
  assert.equal(E.extractDiscussionDetail({}, 'fallback'), 'fallback');
  assert.equal(E.extractDiscussionDetail({ detail: 42, message: null }, 'fallback'), 'fallback');
});

test('asDiscussionError surfaces the server detail while preserving status', () => {
  const error = new ApiError('Request failed', 404, { detail: 'Discussion unavailable' });
  const mapped = E.asDiscussionError(error);
  assert.equal(mapped.message, 'Discussion unavailable');
  assert.equal(mapped.statusCode, 404);
});

test('asDiscussionError uses a status fallback when the body is empty', () => {
  const mapped = E.asDiscussionError(new ApiError('Request failed', 503, {}));
  assert.equal(mapped.message, 'Discussion temporarily unavailable');
});

test('asDiscussionError does not swallow non-API errors', () => {
  assert.throws(() => E.asDiscussionError(new Error('other')), /other/);
});
