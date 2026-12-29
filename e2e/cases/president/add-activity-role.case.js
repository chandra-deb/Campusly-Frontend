'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.add-activity-role',
  title: 'President adds a child role to a multi-role activity',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'roles'],
  order: 72,
  dependsOn: [],
  description: 'Add Role validates required labels, creates a linked child role with mode/session eligibility, and refreshes the roles list.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureLinkHostActivity();
    this.roleLabel = `Audit Judge ${Date.now() % 10000}`;
    const roleLabel = `Audit Judge ${Date.now() % 10000}`;
    await step('Open Manage Activity roles and validate empty role form', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.clickText(page, '+ Add role');
      await U.waitBody(page, 'Add Role', 10000);
      await U.clickText(page, 'Create Role');
      await U.waitBody(page, 'Role label is required.', 8000);
    });

    await step('Fill role label and create the child role', async () => {
      await U.fillPlaceholder(page, 'e.g. Participant, Audience, Volunteer', roleLabel);
      await U.fillPlaceholder(page, 'Optional role description', 'Audit child role description');
      await U.sleep(500);
      const create = page.locator('.role-form-sheet uni-button, .role-form-sheet button').filter({ hasText: 'Create Role' }).last();
      await create.click();
      await U.waitBodyGone(page, 'Add Role', 12000);
      await U.waitBody(page, roleLabel, 12000);
      const body = await U.bodyText(page);
      expect(body).toContain(roleLabel);
      expect(body).toContain('DRAFT');
      const roles = (await api.get(`/activities/${fx.id}/roles`, 'president')).roles || [];
      const role = roles.find((r) => r.role_label === roleLabel);
      expect(role).toBeTruthy();
      expect(role.status).toBe('DRAFT');
      expect(role.entry_mode).toBe('REGISTERED');
      expect(role.registration_mode).toBe('INDIVIDUAL');
      expect(Array.isArray(role.eligible_session_ids)).toBe(true);
    });
  },
});
