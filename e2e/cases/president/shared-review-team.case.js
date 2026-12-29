'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.shared-review-team',
  title: 'Reviewer opens team registrations in the shared review page',
  role: 'president',
  route: 'modules/shared/pages/activity-registrations',
  tags: ['ui', 'president', 'shared', 'registrations', 'team'],
  order: 50,
  dependsOn: [],
  description: 'Shared review page renders team capacity summary, status filters, team cards and team roster/manage/history actions.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePresidentTeamActivity();
    await step('Open shared review page for a team activity', async () => {
      await H.nav(
        page,
        `modules/shared/pages/activity-registrations?context=president&activityId=${fx.id}`,
        2300,
      );
      await U.waitBody(page, 'Team registrations', 15000);
      await U.waitBody(page, fx.title, 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('ACTIVITY ROSTER');
      expect(body).toMatch(/team places filled|confirmed teams/);
      expect(body).toContain('Waitlisted');
      expect(body).toContain('Team');
      expect(body).toContain(fx.team.name);
      expect(body).toContain('Ganesh');
      expect(body).toContain('History');
    });

    await step('Team card opens roster with Members, Manage and History tabs', async () => {
      await page.locator('.team-card').filter({ hasText: fx.team.name }).first().click();
      await U.waitBody(page, 'Members', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Manage');
      expect(body).toContain('History');
      expect(body).toContain('Ganesh');
      expect(body).toContain('Lakshmi');
      expect(body).toContain('Leader');
    });
  },
});
