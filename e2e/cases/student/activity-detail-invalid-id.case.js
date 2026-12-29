'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.activity-detail-invalid-id',
  title: 'Student activity detail handles missing and non-existent activity IDs',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'error', 'empty'],
  order: 216,
  dependsOn: [],
  description: 'Missing id shows Missing activity id and Retry; a non-existent id shows a not-found error with retry that keeps the graceful error state.',
  run: async ({ page, expect, step }) => {
    await step('Missing activity id shows error state and Retry', async () => {
      await H.nav(page, 'modules/student/pages/activity-detail', 2200);
      await U.waitBody(page, 'Missing activity id', 12000);
      const retry = page.locator('uni-button, button').filter({ hasText: 'Retry' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(600);
      expect(await U.bodyText(page)).toContain('Missing activity id');
    });

    await step('Non-existent activity id shows not-found error and retries safely', async () => {
      await H.nav(page, 'modules/student/pages/activity-detail?id=999999', 2200);
      await U.waitBody(page, 'Retry', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/not found|Failed to load/i);
      const retry = page.locator('uni-button, button').filter({ hasText: 'Retry' }).first();
      await retry.click();
      await U.sleep(800);
      expect(await U.bodyText(page)).toMatch(/not found|Failed to load/i);
    });
  },
});
