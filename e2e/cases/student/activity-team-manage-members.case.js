'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');
const api = require('../../lib/api');

module.exports = defineCase({
  id: 'student.activity-team-manage-members',
  title: 'Team leader adds and removes team members',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'team'],
  order: 25,
  dependsOn: [],
  description: 'Leader sees unavailable candidates explained, adds an eligible member, and removes a member with live roster updates.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManageActivity();
    await step('Open team panel as leader and inspect roster', async () => {
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2300);
      await U.waitBody(page, 'My team', 12000);
      await U.waitBody(page, fx.team.name, 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Members · 2/4');
      expect(body).toContain('Ganesh');
    });

    await step('Unavailable candidate explains why they cannot be selected', async () => {
      await U.fillPlaceholder(page, 'Search name or student ID', 'Sita');
      await U.waitBody(page, 'Sita', 10000);
      await U.sleep(500);
      const body = await U.bodyText(page);
      expect(body).toMatch(/already in (a|another) team|unavailable|Already in/i);
    });

    await step('Add an eligible member', async () => {
      await U.fillPlaceholder(page, 'Search name or student ID', 'Vishnu');
      await U.waitBody(page, 'Vishnu', 10000);
      const candidate = page.locator('[role="button"][aria-label="Select Vishnu"]').first();
      await candidate.click();
      await U.waitBody(page, 'Selected · 1', 6000);
      await U.clickText(page, 'Add selected members');
      expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
      await U.waitBody(page, 'Members · 3/4', 12000);
      await U.waitBody(page, 'Vishnu', 8000);
    });

    await step('Remove a member and verify roster/count update', async () => {
      const row = page.locator('.members-section .student-row').filter({ hasText: 'Ganesh' }).first();
      await row.locator('uni-button, button').filter({ hasText: 'Remove' }).first().click();
      expect(await U.confirmModal(page, { timeout: 5000 })).toBe(true);
      await U.waitBody(page, 'Members · 2/4', 12000);
      await U.sleep(700);
      const body = await U.bodyText(page);
      expect(body).not.toContain('Ganesh');
      const me = await api.get(`/activities/${fx.id}/teams/me`, 'student');
      expect(me.team.member_count).toBe(2);
      expect(me.team.members.some((m) => m.name === 'Ganesh')).toBe(false);
    });
  },
});
