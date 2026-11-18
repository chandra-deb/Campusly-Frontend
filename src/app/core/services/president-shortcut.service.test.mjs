import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

function loadService() {
  const storage = new Map();
  const service = harness({
    './storage.service': {
      getStorageValue: (key) => storage.get(key) ?? null,
      setStorageValue: (key, value) => storage.set(key, value),
      removeStorageValue: (key) => storage.delete(key),
    },
  }).load('app/core/services/president-shortcut.service.ts');
  return { service, storage };
}

test('Manage shortcut is visible from the stored record without re-checking the role', () => {
  const { service } = loadService();

  service.rememberPresidentShortcut();

  assert.equal(service.hasPresidentShortcut(), true);
});

test('removing the shortcut hides the Manage tab on the next check', () => {
  const { service } = loadService();
  service.rememberPresidentShortcut();

  service.removePresidentShortcut();

  assert.equal(service.hasPresidentShortcut(), false);
});

test('expired shortcut is removed and hidden', () => {
  const { service, storage } = loadService();
  storage.set('cams.president.managementShortcut', { expiresAt: Date.now() - 1 });

  assert.equal(service.hasPresidentShortcut(), false);
  assert.equal(storage.size, 0);
});

test('malformed shortcut is removed and hidden', () => {
  const { service, storage } = loadService();
  storage.set('cams.president.managementShortcut', { expiresAt: 'nope' });

  assert.equal(service.hasPresidentShortcut(), false);
  assert.equal(storage.size, 0);
});
