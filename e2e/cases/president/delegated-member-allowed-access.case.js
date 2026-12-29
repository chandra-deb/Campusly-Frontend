'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'president.delegated-member-allowed-access',
  title: 'Delegated Event Ops member sees only allowed management areas',
  role: 'none',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'org-team', 'delegated', 'permission', 'roles'],
  order: 142,
  dependsOn: [],
  description: 'Event Ops org member gets Manage tab, Find student and registration read access, but no Org Team, Blocks, Create activity or review controls.',
  run: async ({ page, context, expect, step }) => {
    const delegated = await F.ensureDelegatedMemberFixture('202383000005', 'event_ops', 'Audit Ops');
    const pending = await F.ensureDelegatedPendingActivity();
    await U.loginAs(page, context, '202383000005');

    await step('Delegated member sees Manage card, tab and limited dashboard actions', async () => {
      await H.nav(page, 'modules/student/pages/me', 2000);
      await U.waitBody(page, 'STUDENT PROFILE', 12000);
      await U.waitBody(page, 'Audit Ops', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Manage');
      const labels = await page.locator('.u-tabbar-item__text').allInnerTexts();
      expect(labels.map((t) => t.trim())).toContain('Manage');

      await H.nav(page, 'modules/president/pages/president-activity-list', 2400);
      await U.waitBody(page, 'Audit Ops', 12000);
      expect(await page.locator('[aria-label="Find student"]').isVisible()).toBe(true);
      expect(await page.locator('[aria-label="Org Team"]').count()).toBe(0);
      expect(await page.locator('[aria-label="Blocks"]').count()).toBe(0);
      expect(await page.locator('[aria-label="Create activity"]').count()).toBe(0);

      const me = await api.get('/auth/me', '202383000005');
      const role = (me.organization_roles || []).find((item) => Number(item.org_id) === 1);
      expect(role).toBeTruthy();
      expect(role.role).toBe('MEMBER');
      expect(role.can_manage_members).toBe(false);
      expect(role.powers).toEqual(expect.arrayContaining(['registration.read', 'attendance.manage']));
      expect(role.powers).not.toContain('registration.review');
      expect(role.powers).not.toContain('activity.create');
    });

    await step('Delegated member can read registrations but cannot review them', async () => {
      await H.nav(
        page,
        `modules/president/pages/president-registrations?activityId=${pending.id}`,
        2400,
      );
      await U.waitBody(page, pending.title, 15000);
      await U.waitBody(page, 'Yamuna', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Pending');
      expect(body).not.toContain('Review pending');
      expect(await page.locator('.reg-card-clickable').count()).toBe(0);
      const regs = await api.get(`/activities/${pending.id}/registrations`, '202383000005');
      expect((regs.registrations || []).some((row) => row.student_name === 'Yamuna')).toBe(true);
    });
  },
});
