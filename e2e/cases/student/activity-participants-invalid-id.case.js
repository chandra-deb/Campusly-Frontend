'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.activity-participants-invalid-id',
  title: 'Participants page handles missing and invalid activity IDs',
  role: 'student',
  route: 'modules/student/pages/activity-participants',
  tags: ['ui', 'student', 'activities', 'participants', 'error', 'empty'],
  order: 219,
  dependsOn: [],
  description: 'Participants shows Failed to load / Missing activity id with Try Again for missing id and a retryable error for non-existent ids.',
  run: async ({ page, expect, step }) => {
    await step('Missing id shows Failed to load and Try Again', async () => {
      await H.nav(page, 'modules/student/pages/activity-participants', 2200);
      await U.waitBody(page, 'Failed to load', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Missing activity id');
      const retry = page.locator('uni-button, button').filter({ hasText: 'Try Again' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Missing activity id');
    });

    await step('Non-existent id shows retryable error state', async () => {
      await H.nav(page, 'modules/student/pages/activity-participants?activityId=999999', 2200);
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
