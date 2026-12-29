'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.activity-detail-invalid-id',
  title: 'President Manage Activity shows a graceful error state for missing or invalid IDs',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'error', 'empty'],
  order: 226,
  dependsOn: [],
  description: 'Missing or non-existent activityId must not render an editable Manage Activity shell without an error, retry or back affordance.',
  run: async ({ page, expect, step }) => {
    const issues = [];
    await step('Probe missing and non-existent activity IDs for an explicit error state', async () => {
      const routes = [
        ['missing', 'modules/president/pages/president-activity-detail'],
        ['invalid', 'modules/president/pages/president-activity-detail?activityId=999999'],
      ];
      for (const [label, route] of routes) {
        await H.nav(page, route, 2400);
        await U.sleep(500);
        const body = U.norm(await U.bodyText(page));
        const hasError = /not found|missing|unavailable|failed to load|could not load|no activity/i.test(body);
        const recoveryButtons = await page
          .locator('uni-button, button')
          .filter({ hasText: /Retry|Try Again|Go Back|Back/i })
          .count();
        const hasRecovery = recoveryButtons > 0 || /Retry|Try Again|Go Back/i.test(body);
        if (!hasError) {
          issues.push(`${label}: no explicit error/empty message (body="${body.slice(0, 220)}")`);
        }
        if (!hasRecovery) {
          issues.push(`${label}: no Retry/Try Again/Back affordance`);
        }
      }
    });
    expect(issues).toEqual([]);
  },
});
