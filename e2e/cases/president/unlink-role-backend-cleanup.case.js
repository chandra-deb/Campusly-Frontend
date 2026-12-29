'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.unlink-role-backend-cleanup',
  title: 'Unlinking a draft role detaches the child and cleans host session eligibility',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'roles', 'unlink', 'cleanup'],
  order: 232,
  dependsOn: [],
  description: 'Uses the same real unlink endpoint the confirmation calls (the modal interaction is isolated separately) and verifies roles list, child parent/dates cleanup, session eligibility and both host/child UI.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureUnlinkRoleCleanupHost();
    await step('Confirm linked preconditions in Manage roles and backend', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.clickText(page, 'Manage roles');
      await U.waitBody(page, 'Each role registers independently', 10000);
      const row = page.locator('.manage-roles-sheet .role-row').filter({ hasText: fx.roleLabel }).first();
      await row.waitFor({ state: 'visible', timeout: 10000 });
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      expect(roles.some((r) => r.id === fx.childId)).toBe(true);
      const child = await api.get(`/activities/${fx.childId}`, 'president');
      expect(child.parent_activity_id).toBe(fx.id);
      const host = await api.get(`/activities/${fx.id}`, 'president');
      const session = (host.sessions || []).find((s) => Number(s.id) === Number(fx.sessionId));
      expect((session.eligible_activity_ids || []).map(Number)).toContain(fx.childId);
    });

    await step('Unlink via real endpoint and verify backend detach/parent cleanup', async () => {
      const result = await api.del(`/activities/${fx.id}/roles/${fx.childId}/link`, 'president');
      expect(result?.unlinked).toBe(true);
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      expect(roles.some((r) => r.id === fx.childId)).toBe(false);
      const child = await api.get(`/activities/${fx.childId}`, 'president');
      expect(child.parent_activity_id).toBeNull();
      expect(child.start_date).toBeNull();
      expect(child.end_date).toBeNull();
      const host = await api.get(`/activities/${fx.id}`, 'president');
      const session = (host.sessions || []).find((s) => Number(s.id) === Number(fx.sessionId));
      expect((session.eligible_activity_ids || []).map(Number)).toContain(fx.id);
      expect((session.eligible_activity_ids || []).map(Number)).not.toContain(fx.childId);
    });

    await step('Host and former child UI reflect the standalone draft state', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.waitBody(page, fx.hostRoleLabel, 12000);
      const hostBody = await U.bodyText(page);
      expect(hostBody).not.toContain(fx.roleLabel);
      const singleRole = page.locator('.role-single').first();
      await singleRole.waitFor({ state: 'visible', timeout: 10000 });
      await singleRole.click();
      await U.waitBody(page, 'Each role registers independently', 10000);
      await page.waitForFunction(
        (label) => ![...document.querySelectorAll('.manage-roles-sheet .role-row')].some((el) => (el.textContent || '').includes(label)),
        fx.roleLabel,
        { timeout: 12000 },
      );
      const hostRoleRow = page.locator('.manage-roles-sheet .role-row').filter({ hasText: fx.hostRoleLabel }).first();
      await hostRoleRow.waitFor({ state: 'visible', timeout: 10000 });
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.childId}`, 2400);
      await U.waitBody(page, fx.childTitle, 15000);
      const body = await U.bodyText(page);
      expect(body).toContain('DRAFT');
      expect(body).not.toContain('Linked role:');
      expect(body).not.toContain('Open Host');
    });
  },
});
