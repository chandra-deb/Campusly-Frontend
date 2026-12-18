import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

function loadService() {
  const storage = new Map();
  const service = harness({
    '@/app/core/services/storage.service': {
      getStorageValue: (key) => storage.get(key) ?? null,
      setStorageValue: (key, value) => storage.set(key, value),
      removeStorageValue: (key) => storage.delete(key),
    },
  }).load('app/core/services/notification-preference.service.ts');
  return { service, storage };
}

test('notification preference defaults to undecided', () => {
  const { service } = loadService();
  assert.equal(service.getNotificationPreference(), null);
});

test('notification preference stores granted/declined and ignores malformed values', () => {
  const { service, storage } = loadService();
  service.setNotificationPreference('granted');
  assert.equal(service.getNotificationPreference(), 'granted');
  service.setNotificationPreference('declined');
  assert.equal(service.getNotificationPreference(), 'declined');

  storage.set('cams.notifications.preference', 'maybe');
  assert.equal(service.getNotificationPreference(), null);
  assert.equal(storage.has('cams.notifications.preference'), false);
});
