import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope } from 'vue';
import { harness } from '../tests/social-harness.mjs';

const me = { id: 'user-1', email: 'student@example.edu', organization_roles: [] };

function loadComposable() {
  const seen = [];
  const h = harness({
    '@/app/data/api/auth.api': { meRequest: async () => me },
    '@/app/core/services/president-shortcut.service': {
      hasPresidentShortcut: (user) => {
        seen.push(user);
        return false;
      },
    },
  });
  const scope = effectScope();
  const tab = scope.run(() => h.load('modules/student/composables/use-president-shortcut-tab.ts').usePresidentShortcutTab());
  return { ...tab, seen, stop: () => scope.stop() };
}

test('Manage tab refresh checks the shortcut against the freshly fetched account', async () => {
  const tab = loadComposable();
  try {
    await tab.refresh();
    assert.deepEqual(tab.seen, [me]);
    assert.equal(tab.isVisible.value, false);
  } finally {
    tab.stop();
  }
});

test('Manage tab refresh hides the tab when the account check fails', async () => {
  const h = harness({
    '@/app/data/api/auth.api': { meRequest: async () => { throw Error('offline'); } },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => true },
  });
  const scope = effectScope();
  try {
    const tab = scope.run(() => h.load('modules/student/composables/use-president-shortcut-tab.ts').usePresidentShortcutTab());
    await tab.refresh();
    assert.equal(tab.isVisible.value, false);
  } finally {
    scope.stop();
  }
});
