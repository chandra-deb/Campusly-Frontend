'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.home-activity-navigation',
  title: 'Student opens an activity or All activities from Home',
  role: 'student',
  route: 'modules/student/pages/home',
  tags: ['ui', 'student', 'home', 'activities', 'navigation'],
  order: 10,
  dependsOn: [],
  description: 'Activity preview cards open activity detail with the selected id; All activities opens the browse page.',
  run: async ({ page, expect, step }) => {
    const instant = await F.ensureInstantActivity();
    await step('Open an activity preview card from Home', async () => {
      await H.nav(page, 'modules/student/pages/home', 2200);
      await U.waitBody(page, 'Upcoming & ongoing', 12000);
      await U.clickText(page, instant.title, { exact: false });
      await U.waitBody(page, 'Quick Facts', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/activity-detail');
      expect(hash).toContain(`id=${instant.id}`);
      await expect(page.locator('body')).toContainText(instant.title);
    });

    await step('Browse All activities opens activity-browse', async () => {
      await H.nav(page, 'modules/student/pages/home', 1800);
      await U.waitBody(page, 'All activities', 12000);
      await U.clickText(page, 'All activities', { exact: false });
      await U.waitBody(page, 'Upcoming', 12000);
      expect(await H.currentHash(page)).toContain('modules/student/pages/activity-browse');
    });
  },
});
