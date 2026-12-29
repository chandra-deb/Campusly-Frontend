'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.team-activity-manage-shortcut',
  title: 'President opens team management from a team activity card',
  role: 'president',
  route: 'modules/president/pages/president-activity-list',
  tags: ['ui', 'president', 'dashboard', 'team'],
  order: 62,
  dependsOn: [],
  description: 'Manage Teams on a team activity card opens the team registrations manager for that activity.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensureTeamManageActivity();
    await step('Open dashboard and tap Manage Teams on team activity card', async () => {
      await H.nav(page, 'modules/president/pages/president-activity-list', 2500);
      await U.waitBody(page, 'All activities', 12000);
      const card = page.locator('.activity-card').filter({ hasText: fx.title }).first();
      await card.waitFor({ state: 'visible', timeout: 12000 });
      const manage = card.locator('uni-button, button').filter({ hasText: 'Manage Teams' }).first();
      await manage.click();
      await U.waitBody(page, 'Team registrations', 15000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-registrations');
      expect(hash).toContain(`activityId=${fx.id}`);
      await expect(page.locator('body')).toContainText(fx.title);
    });
  },
});
