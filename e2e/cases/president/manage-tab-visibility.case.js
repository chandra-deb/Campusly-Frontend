'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'president.manage-tab-visibility',
  title: 'President sees and uses the Manage tab after role hydration',
  role: 'president',
  route: 'modules/student/pages/home',
  tags: ['ui', 'president', 'home', 'navigation', 'role'],
  order: 139,
  dependsOn: [],
  description: 'Me hydrates the president organization role, shows the Manage card, and the Home tab bar exposes Manage which opens the President dashboard.',
  run: async ({ page, expect, step }) => {
    await step('Me shows the President management card and Manage tab', async () => {
      await H.nav(page, 'modules/student/pages/me', 2000);
      await U.waitBody(page, 'STUDENT PROFILE', 12000);
      await U.waitBodyMatch(page, /manage organization · president/i, 12000);
      const body = await U.bodyText(page);
      expect(body).toMatch(/manage organization · president/i);
      const labels = await page.locator('.u-tabbar-item__text').allInnerTexts();
      expect(labels.map((t) => t.trim())).toContain('Manage');
    });

    await step('Home shows Manage for the president and tapping it opens the dashboard', async () => {
      await H.nav(page, 'modules/student/pages/home', 2000);
      await U.waitBody(page, 'Campus voices', 12000);
      const labels = await page.locator('.u-tabbar-item__text').allInnerTexts();
      expect(labels.map((t) => t.trim())).toContain('Manage');
      expect(await U.clickText(page, 'Manage', { last: true })).toBe(true);
      await U.waitBody(page, 'President dashboard', 12000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/president/pages/president-activity-list');
    });
  },
});
