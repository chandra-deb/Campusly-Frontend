'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');

module.exports = defineCase({
  id: 'auth.login-invalid-credentials',
  title: 'Invalid login stays on the login page with a field error',
  role: 'none',
  route: 'modules/auth/pages/login',
  tags: ['ui', 'auth', 'login', 'error'],
  order: 3,
  dependsOn: [],
  description: 'A valid student ID with the wrong password shows an inline field error and creates no session.',
  run: async ({ page, context, expect, step }) => {
    await step('Submit wrong password on login', async () => {
      await H.logout(page, context);
      await H.nav(page, 'modules/auth/pages/login', 1400);
      await U.fillPlaceholder(page, 'Enter your student ID', H.ACCOUNTS.student.studentId);
      await U.fillPlaceholder(page, 'Enter your password', 'WrongPassAudit!');
      await page.getByText('Sign in', { exact: true }).last().click();
      await page.locator('.field-error').first().waitFor({ state: 'visible', timeout: 12000 });
    });

    await step('Error is inline and user remains signed out on login', async () => {
      const errorText = (await page.locator('.field-error').first().innerText()).trim();
      expect(errorText.length).toBeGreaterThan(0);
      expect(await H.currentHash(page)).toContain('modules/auth/pages/login');
      const stored = await page.evaluate(() => {
        const keys = Object.keys(localStorage);
        return keys
          .filter((k) => /token|auth/i.test(k))
          .map((k) => localStorage.getItem(k) || '')
          .join('|');
      });
      expect(stored).not.toMatch(/access[_-]?token/i);
    });
  },
});
