'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.activity-rankings-invalid-id',
  title: 'Activity rankings handles missing and invalid activity IDs',
  role: 'student',
  route: 'modules/student/pages/activity-rankings',
  tags: ['ui', 'student', 'activities', 'rankings', 'error', 'empty'],
  order: 218,
  dependsOn: [],
  description: 'Leaderboard shows Missing or invalid activity ID for missing id and a not-found error for non-existent activity IDs, and both expose a Retry control that keeps the graceful error state.',
  run: async ({ page, expect, step }) => {
    const issues = [];
    await step('Probe missing and non-existent IDs for error copy and Retry control', async () => {
      const routes = [
        ['missing', 'modules/student/pages/activity-rankings', 'Missing or invalid activity ID.'],
        ['invalid', 'modules/student/pages/activity-rankings?id=999999', null],
      ];
      for (const [label, route, expectedCopy] of routes) {
        await H.nav(page, route, 2200);
        if (expectedCopy) {
          await U.waitBody(page, expectedCopy, 12000);
        } else {
          await U.waitBodyMatch(page, /not found|Failed to load/i, 12000);
        }
        const body = await U.bodyText(page);
        if (!body.match(/Missing or invalid activity ID\.|not found|Failed to load/i)) {
          issues.push(`${label}: missing error copy (body="${body.replace(/\s+/g, ' ').slice(0, 160)}")`);
        }
        const retry = page.locator('uni-button, button').filter({ hasText: 'Retry' }).first();
        if ((await retry.count()) === 0 || !(await retry.isVisible().catch(() => false))) {
          issues.push(`${label}: error state has no visible Retry control`);
          continue;
        }
        await retry.click();
        await U.sleep(700);
        const retried = await U.bodyText(page);
        if (!retried.match(/Missing or invalid activity ID\.|not found|Failed to load/i)) {
          issues.push(`${label}: retry lost the error state`);
        }
      }
    });
    expect(issues).toEqual([]);
  },
});
