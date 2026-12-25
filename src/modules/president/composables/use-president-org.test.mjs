import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

function loadOrg({ roles = [], meError = null, meRequest } = {}) {
  const calls = { removed: 0, remembered: 0, reLaunch: null, toast: null, meCalls: 0 };
  globalThis.uni = {
    showToast: (opts) => { calls.toast = opts; },
    reLaunch: (opts) => { calls.reLaunch = opts; },
  };
  const h = harness({
    '@/app/data/api/auth.api': {
      meRequest: async () => {
        calls.meCalls += 1;
        if (meRequest) return meRequest(calls.meCalls);
        if (meError) throw meError;
        return { id: 'user-1', organization_roles: roles };
      },
    },
    '@/app/core/services/president-shortcut.service': {
      rememberPresidentShortcut: () => { calls.remembered++; },
      removePresidentShortcut: () => { calls.removed++; },
    },
  });
  const mod = h.load('modules/president/composables/use-president-org.ts');
  return { mod, calls };
}

test('bouncing out of the president area removes the shortcut before returning to me', () => {
  const { mod, calls } = loadOrg();

  mod.bounceOutOfPresidentArea();

  assert.equal(calls.removed, 1);
  assert.equal(calls.reLaunch.url, '/modules/student/pages/me');
});

test('a 403 while manageable organizations remain shows a toast without bouncing', async () => {
  const { mod, calls } = loadOrg({
    roles: [{ org_id: 12, org_name: 'CESS', role: 'MEMBER', is_active: true, is_acting: false, powers: ['activity.create'] }],
  });

  const handled = await mod.handlePresidentApiError({ statusCode: 403 });

  assert.equal(handled, true);
  assert.equal(calls.meCalls, 1);
  assert.equal(calls.removed, 0);
  assert.equal(calls.reLaunch, null);
  assert.equal(calls.toast.title, "You don't have permission for this action");
});

test('a 403 bounces and clears the shortcut only when zero manageable organizations remain', async () => {
  const { mod, calls } = loadOrg({
    roles: [{ org_id: 12, org_name: 'CESS', role: 'MEMBER', is_active: true, is_acting: false, powers: [] }],
  });

  const handled = await mod.handlePresidentApiError({ statusCode: 403 });

  assert.equal(handled, true);
  assert.equal(calls.meCalls, 1);
  assert.equal(calls.removed, 1);
  assert.equal(calls.reLaunch.url, '/modules/student/pages/me');
});

test('a failed /me re-check during a 403 does not bounce the user out of Manage', async () => {
  const { mod, calls } = loadOrg({ meError: new Error('network down') });

  const handled = await mod.handlePresidentApiError({ statusCode: 403 });

  assert.equal(handled, true);
  assert.equal(calls.removed, 0);
  assert.equal(calls.reLaunch, null);
  assert.equal(calls.toast.title, "You don't have permission for this action");
});

test('non-authorization errors do not remove the shortcut or re-check /me', async () => {
  const { mod, calls } = loadOrg();

  const handled = await mod.handlePresidentApiError({ statusCode: 500 });

  assert.equal(handled, false);
  assert.equal(calls.meCalls, 0);
  assert.equal(calls.removed, 0);
  assert.equal(calls.reLaunch, null);
});

test('load exposes multiple manageable organizations, selects one, and remembers the shortcut', async () => {
  const roles = [
    { org_id: 12, org_name: 'CESS', role: 'MEMBER', is_active: true, is_acting: false, powers: ['activity.create', 'activity.edit', 'activity.read_internal'], display_title: 'Drafter' },
    { org_id: 4, org_name: 'Robotics', role: 'PRESIDENT', is_active: true, is_acting: false, powers: ['activity.read_internal', 'attendance.manage'], can_manage_members: true },
  ];
  const h = loadOrg({ roles });
  const composable = h.mod.usePresidentOrg();
  const org = await composable.load();

  assert.equal(org.orgId, 4);
  assert.equal(org.orgName, 'Robotics');
  assert.equal(composable.orgs.value.length, 2);
  assert.equal(h.calls.remembered, 1);
  assert.equal(composable.hasPower('attendance.manage'), true);
  assert.equal(composable.hasPower('activity.publish'), false);

  const selected = composable.selectOrg(12);
  assert.equal(selected.orgId, 12);
  assert.equal(composable.org.value.orgId, 12);
  assert.equal(composable.org.value.displayTitle, 'Drafter');
  assert.equal(composable.hasPower('activity.create'), true);
  assert.equal(composable.hasPower('attendance.manage'), false);
});

test('load clears the shortcut when no organization is manageable', async () => {
  const h = loadOrg({ roles: [] });
  const composable = h.mod.usePresidentOrg();
  const org = await composable.load();
  assert.equal(org, null);
  assert.equal(h.calls.remembered, 0);
  assert.equal(h.calls.removed, 1);
});
