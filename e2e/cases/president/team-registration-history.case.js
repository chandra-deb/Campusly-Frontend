'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.team-registration-history',
  title: 'President views team and activity registration history',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'team'],
  order: 94,
  dependsOn: [],
  description: 'Activity history and team history show event types, scope, actor, affected people, reasons and timestamps.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePresidentTeamActivity();
    await step('Open activity history from team manager', async () => {
      await H.nav(page, `modules/president/pages/president-registrations?activityId=${fx.id}`, 2400);
      await U.waitBody(page, 'History', 15000);
      await U.clickAria(page, 'Activity history');
      await U.waitBody(page, 'Activity history', 12000);
      await U.sleep(1000);
      const body = await U.bodyText(page);
      expect(body).toContain('Team');
      expect(body).toContain('Ganesh');
      expect(body).toMatch(/Effective|recorded|by/i);
      const sheet = page.locator('.team-sheet').first();
      const close = sheet.locator('.close-button').first();
      await close.click();
      await U.sleep(700);
    });

    await step('Open team card History tab', async () => {
      await page.locator('.team-card').filter({ hasText: fx.team.name }).first().click();
      await U.waitBody(page, 'Members', 10000);
      await page.locator('.sheet-tab').filter({ hasText: 'History' }).first().click();
      await U.waitBody(page, 'Team created', 12000).catch(async () => {
        await U.waitBody(page, 'Created', 8000);
      });
      const body = await U.bodyText(page);
      expect(body).toMatch(/Created|Team created/i);
      expect(body).toMatch(/Effective|Recorded|by/i);
      expect(body).toContain('Ganesh');
    });
  },
});
