import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope, ref } from 'vue';
import { harness } from '../tests/social-harness.mjs';

function loadTab({ stored = true, meCalls = { count: 0 } } = {}) {
  const visible = ref(stored);
  const h = harness({
    '@/app/data/api/auth.api': {
      meRequest: async () => { meCalls.count++; return { id: 'user-1' }; },
    },
    '@/app/core/services/president-shortcut.service': {
      hasPresidentShortcut: () => visible.value,
    },
  });
  const scope = effectScope();
  const tab = scope.run(() => h.load('modules/student/composables/use-president-shortcut-tab.ts').usePresidentShortcutTab());
  return { ...tab, visible, meCalls, stop: () => scope.stop() };
}

test('Manage tab is visible on first paint from the stored shortcut, without any me request', () => {
  const tab = loadTab({ stored: true });
  try {
    assert.equal(tab.isVisible.value, true);
    assert.equal(tab.meCalls.count, 0);
  } finally {
    tab.stop();
  }
});

test('refresh re-reads the stored shortcut synchronously so a bounced president loses the tab', () => {
  const tab = loadTab({ stored: true });
  try {
    assert.equal(tab.isVisible.value, true);
    tab.visible.value = false;
    tab.refresh();
    assert.equal(tab.isVisible.value, false);
    assert.equal(tab.meCalls.count, 0);
  } finally {
    tab.stop();
  }
});
