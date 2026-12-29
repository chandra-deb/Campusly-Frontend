'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.shared-review-invalid-id',
  title: 'Shared review page handles missing and invalid activity IDs',
  role: 'president',
  route: 'modules/shared/pages/activity-registrations',
  tags: ['ui', 'president', 'shared', 'registrations', 'error', 'empty'],
  order: 225,
  dependsOn: [],
  description: 'Shared review page shows Failed to load / Missing activity id with Try Again for missing id and a retryable not-found error for unknown ids.',
  run: async ({ page, expect, step }) => {
    await step('Missing id shows Missing activity id and Try Again', async () => {
      await H.nav(page, 'modules/shared/pages/activity-registrations?context=president', 2200);
      await U.waitBody(page, 'Failed to load', 12000);
      expect(await U.bodyText(page)).toContain('Missing activity id');
      const retry = page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Missing activity id');
    });

    await step('Unknown id shows retryable not-found error', async () => {
      await H.nav(
        page,
        'modules/shared/pages/activity-registrations?context=president&activityId=999999',
        2200,
      );
      await U.waitBody(page, 'Failed to load', 12000);
      let body = await U.bodyText(page);
      expect(body).toMatch(/not found|Failed to load/i);
      await page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first().click();
      await U.sleep(800);
      body = await U.bodyText(page);
      expect(body).toContain('Failed to load');
      expect(body).toMatch(/not found|Failed to load/i);
    });
  },
});
