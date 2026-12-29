'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.browse-open-activity',
  title: 'Student opens an activity from the browse list',
  role: 'student',
  route: 'modules/student/pages/activity-browse',
  tags: ['ui', 'student', 'activities', 'navigation'],
  order: 16,
  dependsOn: [],
  description: 'Tapping an activity card opens activity-detail with the tapped activity id in the hash query.',
  run: async ({ page, expect, step }) => {
    const instant = await F.ensureInstantActivity();
    await step('Tap the seeded fixture activity card from browse', async () => {
      await H.nav(page, 'modules/student/pages/activity-browse', 2200);
      await U.waitBody(page, instant.title, 15000);
      await U.clickText(page, instant.title, { exact: false });
      await U.waitBody(page, 'Quick Facts', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/activity-detail');
      expect(hash).toContain(`id=${instant.id}`);
      await expect(page.locator('body')).toContainText(instant.title);
    });
  },
});
