import test from 'node:test';
import assert from 'node:assert/strict';
import { tagWebpushrUser, rememberWebpushrUser } from './webpushr.service.ts';

const UUID_A = '550e8400-e29b-41d4-a716-446655440000';
const UUID_B = '123e4567-e89b-12d3-a456-426614174000';

function installWebpushr() {
  const calls = [];
  globalThis.window = {
    webpushr: (...args) => { calls.push(args); },
  };
  return calls;
}

test.afterEach(() => {
  delete globalThis.window;
});

test('tagWebpushrUser is a no-op when there is no browser window', () => {
  delete globalThis.window;
  assert.equal(tagWebpushrUser({ id: UUID_A }), false);
});

test('tagWebpushrUser is a no-op when Webpushr has not loaded', () => {
  globalThis.window = {};
  assert.equal(tagWebpushrUser({ id: UUID_A }), false);
});

test('tagWebpushrUser tags the subscriber with the CAMS user UUID', () => {
  const calls = installWebpushr();
  assert.equal(tagWebpushrUser({ id: UUID_A }), true);
  assert.deepEqual(calls, [['attributes', { cams_user_id: UUID_A }]]);
});

test('tagWebpushrUser ignores a user without an id', () => {
  const calls = installWebpushr();
  assert.equal(tagWebpushrUser({}), false);
  assert.deepEqual(calls, []);
});

test('rememberWebpushrUser remembers the user for the ready callback and tags', () => {
  const calls = installWebpushr();
  const user = { id: UUID_A };
  assert.equal(rememberWebpushrUser(user), true);
  assert.equal(globalThis.window.__CAMS_CURRENT_USER__, user);
  assert.deepEqual(calls, [['attributes', { cams_user_id: UUID_A }]]);
});

test('rememberWebpushrUser clears the remembered user on logout', () => {
  const calls = installWebpushr();
  rememberWebpushrUser({ id: UUID_A });
  rememberWebpushrUser(null);
  assert.equal(globalThis.window.__CAMS_CURRENT_USER__, null);
  assert.equal(calls.length, 1);
});

test('re-tagging on account switch overwrites the previous user id', () => {
  const calls = installWebpushr();
  tagWebpushrUser({ id: UUID_A });
  tagWebpushrUser({ id: UUID_B });
  assert.deepEqual(calls, [
    ['attributes', { cams_user_id: UUID_A }],
    ['attributes', { cams_user_id: UUID_B }],
  ]);
});
