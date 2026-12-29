'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.session-stats-invalid-id',
  title: 'Session stats handles missing and invalid activity or session IDs',
  role: 'president',
  route: 'modules/president/pages/president-session-stats',
  tags: ['ui', 'president', 'stats', 'error', 'empty'],
  order: 222,
  dependsOn: [],
  description: 'Missing activity/session IDs show Missing activity or session id with Try Again; unknown IDs show a retryable error card.',
  run: async ({ page, expect, step }) => {
    await step('Missing IDs show Missing activity or session id', async () => {
      await H.nav(page, 'modules/president/pages/president-session-stats', 2200);
      await U.waitBody(page, 'Could not load session stats', 12000);
      expect(await U.bodyText(page)).toContain('Missing activity or session id');
      const retry = page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Missing activity or session id');
    });

    await step('Unknown IDs show retryable error state', async () => {
      await H.nav(
        page,
        'modules/president/pages/president-session-stats?activityId=999999&sessionId=999999',
        2200,
      );
      await U.waitBody(page, 'Could not load session stats', 12000);
      let body = await U.bodyText(page);
      expect(body).toMatch(/not found|Failed to load|Failed to fetch/i);
      await page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first().click();
      await U.sleep(800);
      body = await U.bodyText(page);
      expect(body).toContain('Could not load session stats');
      expect(body).toMatch(/not found|Failed to load|Failed to fetch/i);
    });
  },
});
