'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');
const T = require('../../lib/task3-ui');

function sortedIds(detail, sessionId) {
  const session = (detail.sessions || []).find((s) => Number(s.id) === Number(sessionId));
  return session ? [...(session.eligible_activity_ids || [])].map(Number).sort((a, b) => a - b) : null;
}

function sameSet(actual, expected) {
  if (!actual) return false;
  const a = [...actual].map(Number).sort((x, y) => x - y);
  const e = [...expected].map(Number).sort((x, y) => x - y);
  return a.length === e.length && a.every((v, i) => v === e[i]);
}

module.exports = defineCase({
  id: 'president.session-role-eligibility',
  title: 'President configures per-session role eligibility from session actions',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'session', 'roles', 'eligibility'],
  order: 204,
  dependsOn: [],
  description: 'Session actions role checkboxes toggle applies_to_all_roles and eligible role IDs, guard the last eligible role, and persist through All roles changes.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureSessionRoleHost();
    const childA = fx.children[0];
    const childB = fx.children[1];
    const allIds = [fx.id, childA.id, childB.id];
    const detail = () => api.get(`/activities/${fx.id}`, 'president');
    const roleRows = () => page.locator('.session-actions-sheet .role-check-row');
    const findRow = (label) => roleRows().filter({ hasText: label }).first();
    const allRow = () => findRow('All roles');
    const checked = async (loc) => (await loc.getAttribute('aria-checked')) === 'true';

    await step('Open session actions with all roles eligible', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2500);
      await U.waitBody(page, fx.title, 15000);
      const cards = page.locator('.session-card');
      await cards.first().waitFor({ state: 'visible', timeout: 12000 });
      expect(U.norm(await cards.first().innerText())).toContain('All roles');
      await cards.first().locator('[aria-label="Session actions"]').click();
      await U.waitBody(page, 'Session roles', 10000);
      const initial = await detail();
      const session = (initial.sessions || []).find((s) => Number(s.id) === Number(fx.session1Id));
      expect(session?.applies_to_all_roles).toBe(true);
      expect(sameSet(sortedIds(initial, fx.session1Id), allIds)).toBe(true);
      expect(await checked(allRow())).toBe(true);
      expect(await checked(findRow(fx.hostRoleLabel))).toBe(true);
      expect(await checked(findRow(childA.roleLabel))).toBe(true);
      expect(await checked(findRow(childB.roleLabel))).toBe(true);
    });

    await step('Turning All roles off keeps all checked, then per-role toggles update backend ids', async () => {
      await allRow().click();
      await T.waitForSessionRoles(
        fx.id,
        fx.session1Id,
        (session) => session && session.applies_to_all_roles === false && sameSet(session.eligible_activity_ids, allIds),
      );
      await T.waitFor(() => allRow().getAttribute('aria-checked'), (v) => v === 'false', { label: 'All roles unchecked' });

      await findRow(childA.roleLabel).click();
      await T.waitForSessionRoles(
        fx.id,
        fx.session1Id,
        (session) => session && sameSet(session.eligible_activity_ids, [fx.id, childB.id]),
      );
      expect(await checked(findRow(childA.roleLabel))).toBe(false);
      expect(await checked(findRow(fx.hostRoleLabel))).toBe(true);
      expect(await checked(findRow(childB.roleLabel))).toBe(true);

      await findRow(childB.roleLabel).click();
      await T.waitForSessionRoles(
        fx.id,
        fx.session1Id,
        (session) => session && sameSet(session.eligible_activity_ids, [fx.id]),
      );
      expect(await checked(findRow(childB.roleLabel))).toBe(false);
    });

    await step('Last eligible role is protected and All roles can be restored', async () => {
      await findRow(fx.hostRoleLabel).click();
      expect(await U.waitToast(page, 'Select at least one role', 4000)).toBe(true);
      await U.waitBody(page, 'Select at least one role for this session.', 5000);
      const still = await detail();
      expect(sameSet(sortedIds(still, fx.session1Id), [fx.id])).toBe(true);
      expect(await checked(findRow(fx.hostRoleLabel))).toBe(true);

      await findRow(childA.roleLabel).click();
      await T.waitForSessionRoles(
        fx.id,
        fx.session1Id,
        (session) => session && sameSet(session.eligible_activity_ids, [fx.id, childA.id]),
      );
      await allRow().click();
      const restored = await T.waitForSessionRoles(
        fx.id,
        fx.session1Id,
        (session) => session && session.applies_to_all_roles === true,
      );
      expect(sameSet(restored.eligible_activity_ids, allIds)).toBe(true);
      await T.waitFor(() => allRow().getAttribute('aria-checked'), (v) => v === 'true', { label: 'All roles checked' });
      await T.closeSheetViaIcon(page, '.session-actions-sheet .sheet-head .u-icon');
      await U.sleep(400);
      const card = page.locator('.session-card').first();
      expect(U.norm(await card.innerText())).toContain('All roles');
    });
  },
});
