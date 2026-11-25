import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

function loadOrg({ roles = [], meError = null } = {}) {
  const calls = { removed: 0, remembered: 0, reLaunch: null, toast: null };
  globalThis.uni = {
    showToast: (opts) => { calls.toast = opts; },
    reLaunch: (opts) => { calls.reLaunch = opts; },
  };
  const h = harness({
    '@/app/data/api/auth.api': {
      meRequest: async () => {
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

test('bouncing out of the president area removes the shortcut before returning to home', () => {
  const { mod, calls } = loadOrg();

  mod.bounceOutOfPresidentArea();

  assert.equal(calls.removed, 1);
  assert.equal(calls.reLaunch.url, '/modules/student/pages/me');
});

test('a 403 from a president API call bounces and removes the shortcut', () => {
  const { mod, calls } = loadOrg();

  const handled = mod.handlePresidentApiError({ statusCode: 403 });

  assert.equal(handled, true);
  assert.equal(calls.removed, 1);
  assert.equal(calls.reLaunch.url, '/modules/student/pages/me');
});

test('non-authorization errors do not remove the shortcut', () => {
  const { mod, calls } = loadOrg();

  const handled = mod.handlePresidentApiError({ statusCode: 500 });

  assert.equal(handled, false);
  assert.equal(calls.removed, 0);
  assert.equal(calls.reLaunch, null);
});

test('load remembers the shortcut only when the user still has a president role', async () => {
  const president = loadOrg({ roles: [{ org_id: 1, org_name: 'Robotics', role: 'PRESIDENT', is_active: true }] });
  const org = await president.mod.usePresidentOrg().load();
  assert.equal(org.orgName, 'Robotics');
  assert.equal(president.calls.remembered, 1);

  const student = loadOrg({ roles: [] });
  const noOrg = await student.mod.usePresidentOrg().load();
  assert.equal(noOrg, null);
  assert.equal(student.calls.remembered, 0);
});

test('switching workspace uses active president roles and rejects an unrelated org', async () => {
  const { mod } = loadOrg({ roles: [
    { org_id: 1, org_name: 'Robotics', role: 'PRESIDENT', is_active: true },
    { org_id: 2, org_name: 'Debate', role: 'PRESIDENT', is_active: true },
    { org_id: 3, org_name: 'Inactive', role: 'PRESIDENT', is_active: false },
    { org_id: 4, org_name: 'Volunteer', role: 'VOLUNTEER', is_active: true },
  ] });
  const workspace = mod.usePresidentOrg();
  await workspace.load();
  assert.equal(workspace.org.value.orgId, 1);
  assert.equal(JSON.stringify(workspace.workspaces.value.map(org => org.orgId)), '[1,2]');
  assert.equal(workspace.selectOrganization(2).orgName, 'Debate');
  assert.equal(workspace.selectOrganization(3), null);
  assert.equal(workspace.org.value.orgId, 2);
});
