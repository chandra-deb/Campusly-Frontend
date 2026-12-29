'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.progress-detail-invalid-id',
  title: 'Progress detail handles missing and invalid activity IDs',
  role: 'student',
  route: 'modules/student/pages/progress-detail',
  tags: ['ui', 'student', 'progress', 'error', 'empty'],
  order: 217,
  dependsOn: [],
  description: 'Progress detail shows Invalid activity ID with Retry for missing/zero ids, and a not-found error with Retry that keeps the error card after retry.',
  run: async ({ page, expect, step }) => {
    await step('Missing activity id shows Invalid activity ID with Retry', async () => {
      await H.nav(page, 'modules/student/pages/progress-detail', 2200);
      await U.waitBody(page, 'Invalid activity ID', 12000);
      const body = await U.bodyText(page);
      expect(body).toContain('Could not load detail');
      const retry = page.locator('uni-button, button').filter({ hasText: 'Retry' }).first();
      await retry.waitFor({ state: 'visible', timeout: 8000 });
      await retry.click();
      await U.sleep(500);
      expect(await U.bodyText(page)).toContain('Invalid activity ID');
    });

    await step('Non-existent activity id shows error and retries safely', async () => {
      await H.nav(page, 'modules/student/pages/progress-detail?activityId=999999', 2200);
      await U.waitBody(page, 'Could not load detail', 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/not found|Failed to load/i);
      await page.locator('uni-button, button').filter({ hasText: 'Retry' }).first().click();
      await U.sleep(800);
      const retried = await U.bodyText(page);
      expect(retried).toContain('Could not load detail');
      expect(retried).toMatch(/not found|Failed to load/i);
    });
  },
});
