'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.special-checks-invalid-id',
  title: 'Special Check page handles missing and invalid activity IDs',
  role: 'president',
  route: 'modules/president/pages/president-special-checks',
  tags: ['ui', 'president', 'special-check', 'error', 'empty'],
  order: 223,
  dependsOn: [],
  description: 'Missing id shows Special Check Unavailable / Missing activity id; unknown id shows unavailable error; both expose Try again that stays graceful.',
  run: async ({ page, expect, step }) => {
    await step('Missing activityId shows Special Check Unavailable', async () => {
      await H.nav(page, 'modules/president/pages/president-special-checks', 2200);
      await U.waitBody(page, 'Special Check Unavailable', 12000);
      expect(await U.bodyText(page)).toContain('Missing activity id.');
      const retry = page.locator('uni-button, button').filter({ hasText: 'Try again' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Special Check Unavailable');
    });

    await step('Unknown activityId shows unavailable error and retries safely', async () => {
      await H.nav(page, 'modules/president/pages/president-special-checks?activityId=999999', 2200);
      await U.waitBody(page, 'Special Check Unavailable', 12000);
      await page.locator('uni-button, button').filter({ hasText: 'Try again' }).first().click();
      await U.sleep(800);
      const body = await U.bodyText(page);
      expect(body).toContain('Special Check Unavailable');
      expect(body).toMatch(/not found|Unable to load|Special Check/i);
    });
  },
});
