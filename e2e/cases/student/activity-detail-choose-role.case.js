'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-detail-choose-role',
  title: 'Student changes their active role on a multi-role event',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'roles'],
  order: 18,
  dependsOn: [],
  description: 'Multi-role picker lists roles with modes and eligible sessions and switching updates the role chip and details.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureMultiRoleActivity();
    await step('Open multi-role event and open the role picker', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'Choose Role', 12000);
      await U.clickText(page, 'Choose Role');
      await U.waitBody(page, 'Choose Your Role', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Choose Your Role');
      expect(body).toContain('Audit Participant');
      expect(body).toContain('Audit Crew');
      expect(body).toMatch(/Individual/);
      expect(body).toMatch(/session/);
    });

    await step('Select the linked Audit Crew role', async () => {
      const card = page.locator('.role-picker-card').filter({ hasText: 'Audit Crew' }).first();
      await card.waitFor({ state: 'visible', timeout: 8000 });
      await card.click();
      await U.waitBody(page, 'Audit Crew · Individual', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Audit Crew · Individual');
      expect(body).toContain('Audit Crew details');
      expect(body).toContain('Synthetic role-specific details');
      await expect(page.locator('body')).toContainText('Sessions');
    });

    await step('Backend cluster roles match the UI roles', async () => {
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'student')).roles || [];
      expect(roles.some((r) => r.role_label === 'Audit Participant')).toBe(true);
      expect(roles.some((r) => r.role_label === 'Audit Crew')).toBe(true);
    });
  },
});
