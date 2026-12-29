'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.filter-participants',
  title: 'Student searches and filters participants by tab',
  role: 'student',
  route: 'modules/student/pages/activity-participants',
  tags: ['ui', 'student', 'activities', 'participants', 'search'],
  order: 34,
  dependsOn: [],
  description: 'Search by name/department and tab switching filter rows; no-match and empty-tab states explain the result.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePriorityPendingActivity();
    await step('Search participants by name and department', async () => {
      await H.nav(page, `modules/student/pages/activity-participants?activityId=${fx.id}`, 2300);
      await U.waitBody(page, 'Ganesh', 12000);
      const search = page.locator('uni-input input.uni-input-input, input.search-input').first();
      await search.waitFor({ state: 'visible', timeout: 10000 });
      await search.click();
      await search.fill('Ganesh');
      await U.sleep(700);
      let body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).not.toContain('Lakshmi');
      await search.fill('CST');
      await U.sleep(700);
      body = await U.bodyText(page);
      expect(body).toContain('Lakshmi');
      expect(body).not.toContain('Ganesh');
      await search.fill('ZzzNoMatch');
      await U.sleep(700);
      body = await U.bodyText(page);
      expect(body).toContain('No results found for "ZzzNoMatch"');
      await search.fill('');
      await U.sleep(500);
    });

    await step('Switch Registered, Waitlist and Pending tabs', async () => {
      await U.clickText(page, 'Registered');
      await U.sleep(500);
      await U.waitBody(page, 'No participants yet', 8000);
      await U.clickText(page, 'Waitlist');
      await U.sleep(500);
      await U.waitBody(page, 'No one on waitlist', 8000);
      await U.clickText(page, 'Pending');
      await U.sleep(500);
      const body = await U.bodyText(page);
      expect(body).toContain('Ganesh');
      expect(body).toContain('Lakshmi');
    });
  },
});
