'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.activity-detail-share-link',
  title: 'Student copies the public activity share link',
  role: 'student',
  route: 'modules/student/pages/activity-detail',
  tags: ['ui', 'student', 'activities', 'share'],
  order: 29,
  dependsOn: [],
  description: 'Share copies the public /activity?id=... URL and shows confirmation toast.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureShareActivity();
    await step('Open published activity detail and tap Share', async () => {
      await U.grantClipboard(context);
      await H.nav(page, `modules/student/pages/activity-detail?id=${fx.id}`, 2200);
      await U.waitBody(page, fx.title, 12000);
      await U.clickText(page, 'Share');
      const toast = await U.waitToast(page, 'Link copied', 5000);
      expect(toast).toBe(true);
    });

    await step('Clipboard contains public activity share link', async () => {
      const clip = await U.readClipboard(page);
      expect(clip).toContain(`/activity?id=${fx.id}`);
      expect(clip).toMatch(/^https?:\/\//);
    });
  },
});
