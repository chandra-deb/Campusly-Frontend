'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'app.entry-redirect',
  title: 'App entry redirects to login or student home',
  role: 'none',
  route: 'pages/index/index',
  tags: ['ui', 'app', 'navigation', 'auth'],
  order: 1,
  dependsOn: [],
  description: 'The app root route sends signed-out visitors to Student Login and signed-in users to student Home.',
  run: async ({ page, context, expect, step }) => {
    await step('Signed-out root entry opens Student Login', async () => {
      await H.logout(page, context);
      await page.goto(H.BASE + '/', { waitUntil: 'domcontentloaded' });
      await H.dismissPrompts(page);
      await U.waitBody(page, 'Student Login', 15000);
      expect(await H.currentHash(page)).toContain('modules/auth/pages/login');
      await expect(page.locator('body')).toContainText('Student Login');
    });

    await step('Signed-in root entry redirects to student Home', async () => {
      await H.login(page, H.ACCOUNTS.student.studentId);
      await H.nav(page, 'pages/index/index', 1800);
      await U.waitBody(page, 'Campusly', 15000);
      const hash = await H.currentHash(page);
      expect(hash).toContain('modules/student/pages/home');
      await expect(page.locator('body')).toContainText('Campus voices');
    });
  },
});
