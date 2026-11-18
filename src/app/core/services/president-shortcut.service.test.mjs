import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const president = {
  id: 'user-president',
  email: 'president@example.edu',
  organization_roles: [
    { org_id: 1, org_name: 'Robotics Club', role: 'PRESIDENT', is_active: true },
  ],
};
const nonPresident = {
  id: 'user-student',
  email: 'student@example.edu',
  organization_roles: [],
};
const otherPresident = {
  id: 'user-other-president',
  email: 'other@example.edu',
  organization_roles: [
    { org_id: 2, org_name: 'Debate Society', role: 'PRESIDENT', is_active: true },
  ],
};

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

test('Manage shortcut is offered to the verified president it was remembered for', () => {
  const { service } = loadService();

  service.rememberPresidentShortcut(president);

  assert.equal(service.hasPresidentShortcut(president), true);
});

test('Manage shortcut is hidden from a non-president even with a stored shortcut', () => {
  const { service } = loadService();
  service.rememberPresidentShortcut(president);

  assert.equal(service.hasPresidentShortcut(nonPresident), false);
});

test('Manage shortcut is hidden from a different user, even another verified president', () => {
  const { service } = loadService();
  service.rememberPresidentShortcut(president);

  assert.equal(service.hasPresidentShortcut(otherPresident), false);
});

test('Manage shortcut is hidden when the stored shortcut belongs to no recognizable user', () => {
  const { service } = loadService();
  service.rememberPresidentShortcut({ organization_roles: president.organization_roles });

  assert.equal(service.hasPresidentShortcut(president), false);
});
