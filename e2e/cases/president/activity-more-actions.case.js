'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'president.activity-more-actions',
  title: 'President uses activity more-actions tools',
  role: 'president',
  route: 'modules/president/pages/president-activity-detail',
  tags: ['ui', 'president', 'activity', 'navigation'],
  order: 76,
  dependsOn: [],
  description: 'More actions copies the public share link and navigates to Special Checks and Block students with activity context.',
  run: async ({ page, context, expect, step }) => {
    const fx = await F.ensureShareActivity();
    await step('Open More actions and Share activity', async () => {
      await U.grantClipboard(context);
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await U.waitBody(page, fx.title, 15000);
      await U.clickAria(page, 'More actions');
      await U.waitBody(page, 'Share activity', 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Share activity');
      expect(body).toContain('Special Checks');
      expect(body).toContain('Block students');
      await U.clickText(page, 'Share activity');
      expect(await U.waitToast(page, 'Activity link copied', 5000)).toBe(true);
      const clip = await U.readClipboard(page);
      expect(clip).toContain(`/activity?id=${fx.id}`);
    });

    await step('Special Checks opens with activity context', async () => {
      await U.clickAria(page, 'More actions');
      await U.waitBody(page, 'Special Checks', 8000);
      await U.clickText(page, 'Special Checks');
      await U.waitBody(page, 'Special Check', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-special-checks');
      expect(hash).toContain(`activityId=${fx.id}`);
    });

    await step('Block students opens block creation with activity context', async () => {
      await H.nav(page, `modules/president/pages/president-activity-detail?activityId=${fx.id}`, 2400);
      await page.locator('[aria-label="More actions"]').first().waitFor({ state: 'visible', timeout: 12000 });
      await U.clickAria(page, 'More actions');
      await U.waitBody(page, 'Block students', 8000);
      await U.clickText(page, 'Block students');
      await U.waitBody(page, 'Block students', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-block-create');
      expect(decodeURIComponent(hash)).toContain(`activityId=${fx.id}`);
    });
  },
});
