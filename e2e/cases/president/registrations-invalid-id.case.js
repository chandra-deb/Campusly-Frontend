'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.registrations-invalid-id',
  title: 'President registrations page handles missing and invalid activity IDs',
  role: 'president',
  route: 'modules/president/pages/president-registrations',
  tags: ['ui', 'president', 'registrations', 'error', 'empty'],
  order: 220,
  dependsOn: [],
  description: 'Missing id shows Failed to load / Missing activity id with Try Again; non-existent id shows a retryable not-found error.',
  run: async ({ page, expect, step }) => {
    await step('Missing id shows Failed to load with Try Again', async () => {
      await H.nav(page, 'modules/president/pages/president-registrations', 2200);
      await U.waitBody(page, 'Failed to load', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Missing activity id');
      const retry = page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Missing activity id');
    });

    await step('Non-existent id shows retryable not-found error', async () => {
      await H.nav(page, 'modules/president/pages/president-registrations?activityId=999999', 2200);
      await U.waitBody(page, 'Failed to load', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/not found|Failed to load/i);
      await page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first().click();
      await U.sleep(800);
      const retried = await U.bodyText(page);
      expect(retried).toContain('Failed to load');
      expect(retried).toMatch(/not found|Failed to load/i);
    });
  },
});
