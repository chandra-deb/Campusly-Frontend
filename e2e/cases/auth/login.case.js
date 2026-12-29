'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'auth.login',
  title: 'Student signs in with student ID and demo password',
  role: 'none',
  route: 'modules/auth/pages/login',
  tags: ['ui', 'auth', 'login'],
  order: 2,
  dependsOn: [],
  description: 'Valid seeded student credentials sign in and land on the student Home dashboard with the tab bar.',
  run: async ({ page, context, expect, step }) => {
    await step('Open Student Login and submit seeded credentials', async () => {
      await H.logout(page, context);
      await H.nav(page, 'modules/auth/pages/login', 1400);
      await expect(page.locator('body')).toContainText('Student Login');
      await U.fillPlaceholder(page, 'Enter your student ID', H.ACCOUNTS.student.studentId);
      await U.fillPlaceholder(page, 'Enter your password', H.PASSWORD);
      await page.getByText('Sign in', { exact: true }).last().click();
      await U.waitBody(page, 'Campus voices', 20000);
    });

    await step('Home opens with the bottom tab bar', async () => {
      expect(await H.currentHash(page)).toContain('modules/student/pages/home');
      const body = await U.bodyText(page);
      expect(body).toContain('Campusly');
      expect(body).toContain('Home');
      expect(body).toContain('Activities');
      expect(body).toContain('Progress');
      expect(body).toContain('Me');
    });
  },
});
