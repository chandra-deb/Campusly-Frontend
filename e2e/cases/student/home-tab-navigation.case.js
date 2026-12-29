'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'student.home-tab-navigation',
  title: 'Student navigates the bottom tab bar',
  role: 'student',
  route: 'modules/student/pages/home',
  tags: ['ui', 'student', 'home', 'navigation'],
  order: 11,
  dependsOn: [],
  description: 'Bottom tabs navigate to Activities, Progress, Me and Home, and Manage is hidden for a plain student.',
  run: async ({ page, expect, step }) => {
    await step('Open Home and verify plain student tab bar', async () => {
      await H.nav(page, 'modules/student/pages/home', 1800);
      const labels = await page.locator('.u-tabbar-item__text').allInnerTexts();
      const tabs = labels.map((t) => t.trim()).filter(Boolean);
      expect(tabs).toEqual(expect.arrayContaining(['Home', 'Activities', 'Progress', 'Me']));
      expect(tabs).not.toContain('Manage');
    });

    await step('Tap Activities, Progress, Me and Home tabs', async () => {
      const checks = [
        ['Activities', 'modules/student/pages/activity-browse'],
        ['Progress', 'modules/student/pages/progress-list'],
        ['Me', 'modules/student/pages/me'],
        ['Home', 'modules/student/pages/home'],
      ];
      for (const [tab, route] of checks) {
        await U.clickText(page, tab, { last: true, timeout: 4000 });
        await page.waitForFunction((needle) => location.hash.includes(needle), route, { timeout: 10000 }).catch(async () => {
          // some tabs use redirect and DOM updates; re-check body
        });
        await U.sleep(900);
        const hash = await H.currentHash(page);
        expect(hash).toContain(route);
      }
    });
  },
});
